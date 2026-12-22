import { applyDaoHeartModifiers, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { getIsoWeekBounds, evaluateSectMissions, resolveSectRank, type SectMissionEvaluation, type SectRankProgress } from '@/domain/sect';
import type { AccountStateRow, InnerWorldLandmarksMap, SettingsConfig } from '@/domain/types';
import { SectClaimMissionRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { loadInnerWorldStateRow, resolveEffectiveMaxDaoHeartBonus } from '@/server/services/inner-world-service';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export interface SectEvaluationBundle {
  sectName: string;
  rank: SectRankProgress;
  missions: SectMissionEvaluation[];
  claimableCount: number;
  totalClaims: number;
}

export async function evaluateSectSnapshotFromData(params: {
  todayIso: string;
  accountState: AccountStateRow;
  settings: SettingsConfig;
  blocks: ReadonlyArray<{ effective_date: string; active_seconds: number; constituent_entry_ids: number[] }>;
  todayEntryProjectMap: ReadonlyMap<number, number | null>;
  verifiedPbSeconds: number;
  claimedKeys: ReadonlySet<string>;
  totalClaims: number;
  bountyScrollActiveToday: boolean;
  landmarks?: InnerWorldLandmarksMap;
}): Promise<SectEvaluationBundle> {
  const { settings, accountState, todayIso } = params;
  const effDh = applyDaoHeartModifiers({
    rawScorePct: Number(accountState.dao_heart_score ?? 0),
    todayIso,
    tribulationDebuff: Number(accountState.dao_heart_tribulation_debuff ?? 0),
    tribulationDate: accountState.dao_heart_tribulation_date ?? null,
    incenseBonus: Number(accountState.dao_heart_incense_bonus ?? 0),
    incenseDate: accountState.dao_heart_incense_date ?? null,
    floorPct: settings.mohasba.dao_heart_floor,
    maxBonusPct: resolveEffectiveMaxDaoHeartBonus(settings.mohasba.max_dao_heart_bonus_pct, params.landmarks),
  });

  const weights = settings.toggl.project_weights ?? {};
  const minHeavyWeight = settings.sect.heavy_project_min_weight ?? 2.0;
  const priorityProjectIds = new Set<number>(
    Object.entries(weights)
      .filter(([, w]) => typeof w === 'number' && w >= minHeavyWeight)
      .map(([pid]) => Number(pid))
      .filter((n) => Number.isFinite(n))
  );

  let todayHeavyProjectSeconds = 0;
  if (priorityProjectIds.size > 0) {
    for (const b of params.blocks) {
      if (b.effective_date !== todayIso) continue;
      const ids = b.constituent_entry_ids ?? [];
      const hasPriority = ids.some((eid) => {
        const pid = params.todayEntryProjectMap.get(eid);
        return pid !== null && pid !== undefined && priorityProjectIds.has(pid);
      });
      if (hasPriority) {
        todayHeavyProjectSeconds += b.active_seconds;
      }
    }
  }

  const missions = evaluateSectMissions({
    todayIso,
    sectConfig: settings.sect,
    blocks: params.blocks,
    todayHeavyProjectSeconds,
    hasPriorityProjectsConfigured: priorityProjectIds.size > 0,
    effectiveDaoHeartScore: effDh.effectiveScorePct,
    verifiedPbSeconds: params.verifiedPbSeconds,
    claimedKeys: params.claimedKeys,
    bountyScrollActiveToday: params.bountyScrollActiveToday,
  });

  return {
    sectName: settings.sect.name,
    rank: resolveSectRank(Number(accountState.sect_contribution ?? 0)),
    missions,
    claimableCount: missions.filter((m) => m.completed && !m.claimed).length,
    totalClaims: params.totalClaims,
  };
}

export async function claimSectMission(
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = SectClaimMissionRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [acctRes, latest, iwRow] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    loadInnerWorldStateRow(),
  ]);
  if (acctRes.error || !acctRes.data) {
    throw new Error(`Failed to load account_state: ${acctRes.error?.message}`);
  }

  const accountState = acctRes.data as AccountStateRow;
  const settings = latest.config_json;
  const tz = settings.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const { weekKey, weekStartIso } = getIsoWeekBounds(todayIso);

  const [blocksRes, pbRes, claimsRes, bountyRes] = await Promise.all([
    db
      .from('seclusion_blocks')
      .select('effective_date, active_seconds, constituent_entry_ids')
      .eq('is_active', true)
      .gte('effective_date', weekStartIso),
    db
      .from('seclusion_blocks')
      .select('active_seconds')
      .eq('is_active', true)
      .order('active_seconds', { ascending: false })
      .limit(1),
    db.from('sect_mission_claims').select('claim_key').in('period_key', [todayIso, weekKey]),
    db
      .from('pavilion_purchases')
      .select('id')
      .eq('item_id', 'sect_bounty_scroll')
      .eq('effective_date', todayIso)
      .limit(1),
  ]);

  if (blocksRes.error) throw new Error(`Sect blocks query failed: ${blocksRes.error.message}`);
  if (pbRes.error) throw new Error(`Sect PB query failed: ${pbRes.error.message}`);
  if (claimsRes.error) throw new Error(`Sect claims query failed: ${claimsRes.error.message}`);
  if (bountyRes.error) throw new Error(`Sect bounty query failed: ${bountyRes.error.message}`);

  const blocks = (blocksRes.data ?? []).map((b) => ({
    effective_date: String(b.effective_date),
    active_seconds: Number(b.active_seconds ?? 0),
    constituent_entry_ids: Array.isArray(b.constituent_entry_ids)
      ? (b.constituent_entry_ids as unknown[]).map(Number)
      : [],
  }));

  const todayEntryIds = Array.from(
    new Set(
      blocks
        .filter((b) => b.effective_date === todayIso)
        .flatMap((b) => b.constituent_entry_ids)
    )
  );

  const todayEntryProjectMap = new Map<number, number | null>();
  if (todayEntryIds.length > 0) {
    const { data: rawRows, error: rawErr } = await db
      .from('toggl_raw_entries_cache')
      .select('toggl_entry_id, project_id')
      .in('toggl_entry_id', todayEntryIds);
    if (rawErr) throw new Error(`Sect raw entries query failed: ${rawErr.message}`);
    for (const r of rawRows ?? []) {
      todayEntryProjectMap.set(Number(r.toggl_entry_id), r.project_id === null ? null : Number(r.project_id));
    }
  }

  const claimedKeys = new Set((claimsRes.data ?? []).map((c) => String(c.claim_key)));
  const bundle = await evaluateSectSnapshotFromData({
    todayIso,
    accountState,
    settings,
    blocks,
    todayEntryProjectMap,
    verifiedPbSeconds: Number(pbRes.data?.[0]?.active_seconds ?? 0),
    claimedKeys,
    totalClaims: claimedKeys.size,
    bountyScrollActiveToday: (bountyRes.data?.length ?? 0) > 0,
    landmarks: iwRow.landmarks_json,
  });

  const target = bundle.missions.find(
    (m) => m.id === parsed.data.missionId && m.periodType === parsed.data.periodType
  );
  if (!target) {
    return { status: 404, body: { error: 'NOT_FOUND' } };
  }
  if (target.claimed) {
    return { status: 409, body: { error: 'ALREADY_CLAIMED' } };
  }
  if (!target.completed) {
    return { status: 400, body: { error: 'MISSION_NOT_COMPLETED' } };
  }

  return dbRpc.claimSectMission({
    claimKey: target.claimKey,
    periodType: target.periodType,
    periodKey: target.periodKey,
    missionId: target.id,
    title: target.titleAr,
    effectiveDate: todayIso,
    qiAwarded: target.rewards.qi,
    stonesAwarded: target.rewards.stones,
    essenceAwarded: target.rewards.essence,
    contributionAwarded: target.rewards.contribution,
  });
}
