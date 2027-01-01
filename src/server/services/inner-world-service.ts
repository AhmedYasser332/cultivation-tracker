import { addDaysIso, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { DEFAULT_INNER_WORLD_CONFIG } from '@/domain/defaults';
import {
  computeCultivatorCensus,
  computeInnerWorldDomains,
  computeInnerWorldWeather,
  computeThreePathEquilibrium,
  DEFAULT_INNER_WORLD_LANDMARKS,
  evaluateFoundationEligibility,
  getFledglingCeiling,
  getImmortalCeiling,
  normalizeLandmarksMap,
  type CosmicMetricsBucket,
  type CultivatorCensusRow,
  type FoundationEligibilityResult,
  type InnerWorldPassives,
  type ThreePathEquilibrium,
} from '@/domain/inner-world';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import type {
  AccountStateRow,
  InnerWorldLandmarksMap,
  InnerWorldUnitMode,
  SettingsConfig,
} from '@/domain/types';
import {
  InnerWorldPreferencesRequestSchema,
  InnerWorldRefineFoundationRequestSchema,
  InnerWorldUpgradeRequestSchema,
} from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { sha256Hex } from '@/server/security/crypto';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export interface InnerWorldStateRow {
  id: number;
  landmarks_json: InnerWorldLandmarksMap;
  fledgling_color_level: number | null;
  immortal_potential_tier: number | null;
  preferred_unit_mode: InnerWorldUnitMode;
  updated_at: string;
}

export interface InnerWorldSnapshot {
  landmarks: InnerWorldLandmarksMap;
  fledglingColorLevel: number | null;
  immortalPotentialTier: number | null;
  preferredUnitMode: InnerWorldUnitMode;
  fledglingCeilingRank: number;
  immortalCeilingRank: number;
  foundationGatesEnabled: boolean;
  refineCostPerDeltaFledgling: number;
  refineCostPerDeltaImmortal: number;
  primary: CosmicMetricsBucket;
  cells: CosmicMetricsBucket & { awakened: number; ratioPct: number };
  total: CosmicMetricsBucket;
  passives: InnerWorldPassives;
  equilibrium: ThreePathEquilibrium;
  weather: ReturnType<typeof computeInnerWorldWeather>;
  census: CultivatorCensusRow[];
  totalCultivators: number;
  eligibility: FoundationEligibilityResult;
  recentUpgrades: Array<{
    id: number;
    action_kind: string;
    target_key: string;
    from_level: number;
    to_level: number;
    essence_cost: number;
    created_at: string;
  }>;
}

export async function loadInnerWorldStateRow(): Promise<InnerWorldStateRow> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('inner_world_state')
    .select('id, landmarks_json, fledgling_color_level, immortal_potential_tier, preferred_unit_mode, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    // Only fall back on missing pre-migration table (Postgres 42P01); fail closed on any other DB error
    if (error.code === '42P01' || /relation\s+"?public\.inner_world_state"?\s+does not exist/i.test(error.message)) {
      return {
        id: 1,
        landmarks_json: { ...DEFAULT_INNER_WORLD_LANDMARKS },
        fledgling_color_level: null,
        immortal_potential_tier: null,
        preferred_unit_mode: 'cosmic',
        updated_at: new Date().toISOString(),
      };
    }
    throw new Error(`Failed to load inner_world_state: ${error.message}`);
  }

  return {
    id: 1,
    landmarks_json: normalizeLandmarksMap(data?.landmarks_json),
    fledgling_color_level:
      data?.fledgling_color_level === null || data?.fledgling_color_level === undefined
        ? null
        : Number(data.fledgling_color_level),
    immortal_potential_tier:
      data?.immortal_potential_tier === null || data?.immortal_potential_tier === undefined
        ? null
        : Number(data.immortal_potential_tier),
    preferred_unit_mode: data?.preferred_unit_mode === 'scientific' ? 'scientific' : 'cosmic',
    updated_at: String(data?.updated_at ?? new Date().toISOString()),
  };
}

/**
 * Single cross-surface helper ensuring every TS `applyDaoHeartModifiers` callsite
 * respects `law_equilibrium_dome`'s +1%/Lv cap bonus (hard ceiling 25%) matching SQL.
 */
export function resolveEffectiveMaxDaoHeartBonus(
  baseMaxBonusPct: number,
  landmarks: InnerWorldLandmarksMap | null | undefined
): number {
  const domeLv = Math.max(0, Math.min(5, Math.floor(Number(landmarks?.law_equilibrium_dome ?? 0) || 0)));
  return Math.min(25, baseMaxBonusPct + domeLv);
}

/**
 * Server-authoritative computation of Foundation eligibility from live Postgres metrics.
 * HTTP request bodies NEVER supply or override eligible levels.
 */
export async function computeLiveFoundationEligibility(params: {
  accountState: AccountStateRow;
  innerWorldRow: InnerWorldStateRow;
  settings: SettingsConfig;
  todayIso: string;
  effectiveDaoHeartScore: number;
}): Promise<FoundationEligibilityResult> {
  const db = getSupabaseAdmin();
  const sevenDaysAgoIso = addDaysIso(params.todayIso, -6);

  const [pbRes, twoHourRes, trib7dRes] = await Promise.all([
    db
      .from('seclusion_blocks')
      .select('active_seconds')
      .eq('is_active', true)
      .order('active_seconds', { ascending: false })
      .limit(1),
    db
      .from('seclusion_blocks')
      .select('block_key', { count: 'exact', head: true })
      .eq('is_active', true)
      .gte('active_seconds', 7200),
    db
      .from('tribulation_evaluations')
      .select('eval_date, status')
      .gte('eval_date', sevenDaysAgoIso)
      .eq('status', 'penalized'),
  ]);

  if (pbRes.error) throw new Error(`Foundation PB query failed: ${pbRes.error.message}`);
  if (twoHourRes.error) throw new Error(`Foundation 2h blocks query failed: ${twoHourRes.error.message}`);
  if (trib7dRes.error) throw new Error(`Foundation tribulation query failed: ${trib7dRes.error.message}`);

  const longestBlockMinutes = Math.floor(Number(pbRes.data?.[0]?.active_seconds ?? 0) / 60);
  const deepTwoHourBlocksCount = twoHourRes.count ?? 0;
  const cleanTribulation7d = (trib7dRes.data?.length ?? 0) === 0;

  const lv = params.innerWorldRow.landmarks_json;
  const totalLandmarkLevels =
    lv.sanctuary_gardens +
    lv.spirit_vein_nexus +
    lv.astral_law_observatory +
    lv.soul_anchor_pavilion +
    lv.cellular_star_net +
    lv.law_equilibrium_dome;

  const rank23Threshold = Math.round(
    (CANONICAL_REALMS[22]?.base_qi_threshold ?? 48300) * params.settings.progression.realm_pacing_scale
  );
  const surplusQiAboveRank23 = Math.max(0, Number(params.accountState.cumulative_qi ?? 0) - rank23Threshold);

  // Foundation eligibility uses Mohasba's true 7-day rolling Dao Heart score (uncontaminated by same-day incense)
  return evaluateFoundationEligibility(
    {
      longestBlockMinutes,
      deepTwoHourBlocksCount,
      daoHeart7dAvg: Number(params.accountState.dao_heart_score ?? 0),
      totalLandmarkLevels,
      surplusQiAboveRank23,
      cleanTribulation7d,
      fledglingColorLevel: params.innerWorldRow.fledgling_color_level,
    },
    params.settings.inner_world ?? DEFAULT_INNER_WORLD_CONFIG
  );
}

export async function buildInnerWorldSnapshot(params: {
  accountState: AccountStateRow;
  innerWorldRow: InnerWorldStateRow;
  settings: SettingsConfig;
  todayIso: string;
  effectiveDaoHeartScore: number;
  tribulationActiveToday: boolean;
  densityBonusBp?: number;
}): Promise<InnerWorldSnapshot> {
  const db = getSupabaseAdmin();
  const [eligibility, upgradesRes] = await Promise.all([
    computeLiveFoundationEligibility({
      accountState: params.accountState,
      innerWorldRow: params.innerWorldRow,
      settings: params.settings,
      todayIso: params.todayIso,
      effectiveDaoHeartScore: params.effectiveDaoHeartScore,
    }),
    db
      .from('inner_world_upgrades')
      .select('id, action_kind, target_key, from_level, to_level, essence_cost, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (upgradesRes.error) throw new Error(`Bootstrap upgrades query failed: ${upgradesRes.error.message}`);
  const domains = computeInnerWorldDomains({
    densityBonusBp: params.densityBonusBp,
    rank: params.accountState.current_realm_rank,
    daoHeartScore: params.effectiveDaoHeartScore,
    tribulationActive: params.tribulationActiveToday,
    landmarks: params.innerWorldRow.landmarks_json,
  });

  const census = computeCultivatorCensus({
    rank: params.accountState.current_realm_rank,
    primaryBeings: domains.primary.beings,
    cellsBeings: domains.cells.beings,
    spiritVeinLevel: params.innerWorldRow.landmarks_json.spirit_vein_nexus,
  });

  const equilibrium = computeThreePathEquilibrium({
    rank: params.accountState.current_realm_rank,
    daoHeartScore: params.effectiveDaoHeartScore,
    tribulationActive: params.tribulationActiveToday,
    landmarks: params.innerWorldRow.landmarks_json,
  });

  const weather = computeInnerWorldWeather(params.effectiveDaoHeartScore, params.tribulationActiveToday);
  const iwCfg = params.settings.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;

  return {
    landmarks: params.innerWorldRow.landmarks_json,
    fledglingColorLevel: params.innerWorldRow.fledgling_color_level,
    immortalPotentialTier: params.innerWorldRow.immortal_potential_tier,
    preferredUnitMode: params.innerWorldRow.preferred_unit_mode,
    fledglingCeilingRank: getFledglingCeiling(params.innerWorldRow.fledgling_color_level),
    immortalCeilingRank: getImmortalCeiling(params.innerWorldRow.immortal_potential_tier),
    foundationGatesEnabled: iwCfg.foundation_gates_enabled,
    refineCostPerDeltaFledgling: iwCfg.refine_cost_per_delta_fledgling,
    refineCostPerDeltaImmortal: iwCfg.refine_cost_per_delta_immortal,
    primary: domains.primary,
    cells: domains.cells,
    total: domains.total,
    passives: domains.passives,
    equilibrium,
    weather,
    census,
    totalCultivators: census.reduce((sum, r) => sum + r.totalCount, 0),
    eligibility,
    recentUpgrades: (upgradesRes.data ?? []).map((u) => ({
      id: Number(u.id),
      action_kind: String(u.action_kind),
      target_key: String(u.target_key),
      from_level: Number(u.from_level),
      to_level: Number(u.to_level),
      essence_cost: Number(u.essence_cost),
      created_at: String(u.created_at),
    })),
  };
}

export async function upgradeInnerWorldLandmark(params: {
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = InnerWorldUpgradeRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  await promoteDuePendingIfNeeded();
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const paramsHash = sha256Hex(JSON.stringify(parsed.data));

  return dbRpc.upgradeInnerWorldLandmark({
    ...parsed.data,
    todayIso,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function refineInnerWorldFoundation(params: {
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = InnerWorldRefineFoundationRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  await promoteDuePendingIfNeeded();
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const paramsHash = sha256Hex(JSON.stringify(parsed.data));

  // Eligibility is computed atomically inside SQL rpc_refine_foundation under pg_advisory_xact_lock
  return dbRpc.refineFoundation({
    gate: parsed.data.gate,
    targetLevel: parsed.data.targetLevel,
    todayIso,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function updateInnerWorldPreferences(
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = InnerWorldPreferencesRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('inner_world_state')
    .update({
      preferred_unit_mode: parsed.data.preferredUnitMode,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      status: 500,
      body: { error: 'INTERNAL_ERROR', detail: error?.message ?? 'inner_world_state singleton missing' },
    };
  }

  return { status: 200, body: { preferredUnitMode: parsed.data.preferredUnitMode } };
}
