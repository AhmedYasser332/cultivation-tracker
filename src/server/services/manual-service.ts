import { applyDaoHeartModifiers } from '@/domain/dao-heart';
import { scoreManualFocusSession } from '@/domain/seclusion';
import { evaluateManualDatePolicy, ManualEntryRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { sha256Hex } from '@/server/security/crypto';
import { loadInnerWorldStateRow, resolveEffectiveMaxDaoHeartBonus } from '@/server/services/inner-world-service';
import { getWave3State } from '@/server/services/wave3-state-service';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export async function recordManualEntry(params: {
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = ManualEntryRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [acctRes, latestSettings, iwRow, wave] = await Promise.all([
    db
      .from('account_state')
      .select(
        'dao_heart_score, dao_heart_tribulation_debuff, dao_heart_tribulation_date, dao_heart_incense_bonus, dao_heart_incense_date'
      )
      .eq('id', 1)
      .single(),
    getLatestSettingsVersion(),
    loadInnerWorldStateRow(),
    getWave3State(),
  ]);
  if (acctRes.error || !acctRes.data) {
    throw new Error(`Failed to load account_state: ${acctRes.error?.message}`);
  }

  const cfg = latestSettings.config_json;
  const tz = cfg.account.iana_timezone || 'Africa/Cairo';
  const datePolicy = evaluateManualDatePolicy(parsed.data.effective_date, Date.now(), tz);
  if (!datePolicy.valid) {
    return {
      status: 400,
      body: { error: 'VALIDATION_ERROR', detail: 'لا يمكن التسجيل بتاريخ مستقبلي أو غير صالح' },
    };
  }

  const effDh = applyDaoHeartModifiers({
    rawScorePct: Number(acctRes.data.dao_heart_score ?? 0),
    todayIso: datePolicy.todayIso,
    tribulationDebuff: Number(acctRes.data.dao_heart_tribulation_debuff ?? 0),
    tribulationDate: acctRes.data.dao_heart_tribulation_date ?? null,
    incenseBonus: Number(acctRes.data.dao_heart_incense_bonus ?? 0),
    incenseDate: acctRes.data.dao_heart_incense_date ?? null,
    floorPct: cfg.mohasba.dao_heart_floor,
    maxBonusPct: resolveEffectiveMaxDaoHeartBonus(cfg.mohasba.max_dao_heart_bonus_pct, iwRow.landmarks_json),
  });
  const daoHeartBonusPct = wave.effectiveBonusPct ?? effDh.effectiveBonusPct;
  const paramsHash = sha256Hex(JSON.stringify(parsed.data));

  let qiDelta: number;
  let requestedStones: number;
  let metadata: Record<string, unknown>;

  if (parsed.data.mode === 'focus') {
    if (parsed.data.duration_minutes > cfg.toggl.quarantine_threshold_minutes) {
      return {
        status: 400,
        body: {
          error: 'VALIDATION_ERROR',
          detail: `المدة القصوى للتسجيل اليدوي هي ${cfg.toggl.quarantine_threshold_minutes} دقيقة`,
        },
      };
    }

    const scored = scoreManualFocusSession(
      parsed.data.duration_minutes,
      parsed.data.project_weight,
      cfg,
      daoHeartBonusPct
    );
    qiDelta = scored.finalQi;
    requestedStones = scored.rawStones;
    metadata = {
      mode: 'focus',
      duration_minutes: parsed.data.duration_minutes,
      project_weight: parsed.data.project_weight,
      dao_heart_bonus_pct: daoHeartBonusPct,
      note: parsed.data.note,
    };
  } else {
    qiDelta = parsed.data.qi;
    requestedStones = parsed.data.stones;
    metadata = {
      mode: 'milestone',
      note: parsed.data.note,
    };
  }

  return dbRpc.recordManualEntry({
    effectiveDate: parsed.data.effective_date,
    title: parsed.data.title,
    qiDelta,
    requestedStones,
    stoneEligible: datePolicy.stoneEligible,
    metadata,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function voidManualEntry(params: {
  ledgerId: number;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!Number.isInteger(params.ledgerId) || params.ledgerId <= 0) {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }

  const paramsHash = sha256Hex(JSON.stringify({ ledgerId: params.ledgerId }));
  return dbRpc.voidManualEntry({
    originalLedgerId: params.ledgerId,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}
