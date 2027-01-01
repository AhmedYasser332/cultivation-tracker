import { applyDaoHeartModifiers, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { getIsoWeekBounds, evaluateSectMissions, resolveSectRank, type SectMissionEvaluation, type SectRankProgress } from '@/domain/sect';
import type { AccountStateRow, InnerWorldLandmarksMap, SettingsConfig } from '@/domain/types';
import { SectClaimMissionRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';

import { resolveEffectiveMaxDaoHeartBonus } from '@/server/services/inner-world-service';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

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
  weeklyAcceleratorMinutes?: number;
  effectiveScore?: number;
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
    effectiveDaoHeartScore: params.effectiveScore ?? effDh.effectiveScorePct,
    weeklyAcceleratorMinutes: params.weeklyAcceleratorMinutes,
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
  rawBody: unknown, idemKey?:string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = SectClaimMissionRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const { missionId, periodType, expectedClaimKey } = parsed.data;
  const settings = await getLatestSettingsVersion();
  const effectiveDate = formatIsoDateInTimezone(Date.now(), settings.config_json.account.iana_timezone);
  const periodKey = periodType === 'daily' ? effectiveDate : getIsoWeekBounds(effectiveDate).weekKey;
  if (expectedClaimKey !== [periodType, periodKey, missionId].join(':')) {
    return { status: 409, body: { error: 'CLAIM_EXPIRED', outcome: 'expired', claimKey: expectedClaimKey } };
  }
  return dbRpc.claimSectMission({
    missionId, periodType, periodKey, effectiveDate, idemKey, claimKey: expectedClaimKey,
    title: '', qiAwarded: 0, stonesAwarded: 0, essenceAwarded: 0, contributionAwarded: 0,
  });
}
