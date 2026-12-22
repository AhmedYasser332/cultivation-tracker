import { applyDaoHeartModifiers, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { normalizeActiveEffects } from '@/domain/pavilion';
import type { AccountStateRow } from '@/domain/types';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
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
  const [acctRes, latest, projectsRes] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    db.from('toggl_projects').select('project_id, name, color, active').eq('active', true).order('name', { ascending: true }),
  ]);

  if (acctRes.error || !acctRes.data || projectsRes.error) {
    return jsonNoStore({ error: 'INTERNAL_ERROR' }, 500);
  }

  const acct = acctRes.data as AccountStateRow;
  const cfg = latest.config_json;
  const tz = cfg.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);

  const { data: sandglassToday, error: sandglassErr } = await db
    .from('pavilion_purchases')
    .select('id')
    .eq('item_id', 'extended_sandglass')
    .eq('effective_date', todayIso)
    .limit(1);

  if (sandglassErr) {
    return jsonNoStore({ error: 'INTERNAL_ERROR' }, 500);
  }

  const extendedSandglassActive = (sandglassToday?.length ?? 0) > 0;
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
    maxBonusPct: cfg.mohasba.max_dao_heart_bonus_pct,
  });

  const effects = normalizeActiveEffects(acct.active_effects_json);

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
