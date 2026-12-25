import { applyDaoHeartModifiers, formatIsoDateInTimezone, getIsoDayOfWeek } from '@/domain/dao-heart';
import { DEFAULT_PAVILION_CONFIG } from '@/domain/defaults';
import { computeInnerWorldPassives } from '@/domain/inner-world';
import { normalizeActiveEffects } from '@/domain/pavilion';
import type { AccountStateRow } from '@/domain/types';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import {
  loadInnerWorldStateRow,
  resolveEffectiveMaxDaoHeartBonus,
} from '@/server/services/inner-world-service';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

/**
 * Read-only HUD config endpoint for the MV3 Toggl Seclusion HUD extension.
 * Enforces `requireOwnerSession` ONLY (never CSRF on GET; fetched by SW under host_permissions).
 */
export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [acctRes, latest, projectsRes, iwRow] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    db.from('toggl_projects').select('project_id, name, color, active').eq('active', true).order('name', { ascending: true }),
    loadInnerWorldStateRow(),
  ]);

  if (acctRes.error || !acctRes.data || projectsRes.error) {
    return jsonNoStore({ error: 'INTERNAL_ERROR' }, 500);
  }

  const acct = acctRes.data as AccountStateRow;
  const cfg = latest.config_json;
  const tz = cfg.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);

  const [todayPurchasesRes, todayBlocksRes, todayGraceRes] = await Promise.all([
    db
      .from('pavilion_purchases')
      .select('item_id')
      .in('item_id', ['extended_sandglass', 'seclusion_leave_talisman'])
      .eq('effective_date', todayIso),
    db
      .from('seclusion_blocks')
      .select('active_seconds, end_at')
      .eq('is_active', true)
      .eq('effective_date', todayIso)
      .order('end_at', { ascending: false }),
    db
      .from('grace_day_activations')
      .select('eval_date')
      .eq('eval_date', todayIso)
      .maybeSingle(),
  ]);

  if (todayPurchasesRes.error || todayBlocksRes.error || todayGraceRes.error) {
    return jsonNoStore({ error: 'INTERNAL_ERROR' }, 500);
  }

  const todayItemSet = new Set((todayPurchasesRes.data ?? []).map((p) => String(p.item_id)));
  const extendedSandglassActive = todayItemSet.has('extended_sandglass');
  const tribulationLeaveActive =
    todayItemSet.has('seclusion_leave_talisman') || Boolean(todayGraceRes.data);
  const todayFocusSeconds = (todayBlocksRes.data ?? []).reduce((s, b) => s + Number(b.active_seconds ?? 0), 0);
  const todayFocusMinutes = Math.floor(todayFocusSeconds / 60);
  const latestBlock = todayBlocksRes.data?.[0] ?? null;

  const effectiveGraceMin = extendedSandglassActive
    ? Math.max(cfg.toggl.micro_break_grace_minutes, 15)
    : cfg.toggl.micro_break_grace_minutes;

  const effDh = applyDaoHeartModifiers({
    rawScorePct: Number(acct.dao_heart_score ?? 0),
    todayIso,
    tribulationDebuff: Number(acct.dao_heart_tribulation_debuff ?? 0),
    tribulationDate: acct.dao_heart_tribulation_date ?? null,
    incenseBonus: Number(acct.dao_heart_incense_bonus ?? 0),
    incenseDate: acct.dao_heart_incense_date ?? null,
    floorPct: cfg.mohasba.dao_heart_floor,
    maxBonusPct: resolveEffectiveMaxDaoHeartBonus(cfg.mohasba.max_dao_heart_bonus_pct, iwRow.landmarks_json),
  });

  const iwPassives = computeInnerWorldPassives({
    rank: acct.current_realm_rank,
    daoHeartScore: effDh.effectiveScorePct,
    tribulationActive: effDh.activeDebuff > 0,
    landmarks: iwRow.landmarks_json,
  });

  const effects = normalizeActiveEffects(acct.active_effects_json);
  const isRestDayToday = cfg.tribulation.rest_days.includes(getIsoDayOfWeek(todayIso));

  return jsonNoStore(
    {
      today_iso: todayIso,
      iana_timezone: tz,
      qi_brackets: cfg.toggl.qi_brackets,
      stone_brackets: cfg.toggl.stone_brackets,
      micro_break_grace_minutes: effectiveGraceMin,
      extended_sandglass_active: extendedSandglassActive,
      context_rule: cfg.toggl.context_rule,
      stone_project_weight_cap: cfg.toggl.stone_project_weight_cap,
      dao_heart_score: effDh.effectiveScorePct,
      dao_heart_bonus_pct: effDh.effectiveBonusPct,
      meridian_elixir_charges: effects.meridian_elixir_charges,
      meridian_elixir_qi_cap: cfg.pavilion?.meridian_elixir_qi_cap ?? DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap,
      inner_world_qi_bonus_pct: iwPassives.totalQiBonusPct,
      inner_world_stones_bonus_pct: iwPassives.totalStonesBonusPct,
      today_active_seconds: todayFocusSeconds,
      today_focus_minutes: todayFocusMinutes,
      latest_block_end_at: latestBlock ? String(latestBlock.end_at) : null,
      latest_block_active_seconds: latestBlock ? Number(latestBlock.active_seconds ?? 0) : 0,
      tribulation_enabled: cfg.tribulation.enabled,
      tribulation_daily_min_minutes: cfg.tribulation.daily_min_minutes,
      tribulation_is_rest_day: isRestDayToday,
      tribulation_leave_active: tribulationLeaveActive,
      project_weights: cfg.toggl.project_weights,
      toggl_projects: (projectsRes.data ?? []).map((p) => ({
        project_id: Number(p.project_id),
        name: String(p.name),
        color: (p.color as string | null) ?? null,
      })),
    },
    200
  );
}
