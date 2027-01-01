import {
  DEFAULT_INNER_WORLD_CONFIG,
  DEFAULT_MOHASBA_ACTION_RULE,
  DEFAULT_PAVILION_CONFIG,
  DEFAULT_SECT_CONFIG,
  DEFAULT_TOGGL_PROJECT_WEIGHT,
  DEFAULT_TRIBULATION_CONFIG,
} from './defaults';
import { PAVILION_CATALOG } from './pavilion';
import { evaluateBracketIntegral } from './seclusion';
import type {
  MohasbaActionRule,
  SeclusionBracket,
  SettingsConfig,
  TimestripeHorizon,
} from './types';

export interface QueuedCoolingOffItem {
  setting_key: string;
  proposed_value: unknown;
  previous_value: unknown;
  reason: string;
}

export interface CoolingOffClassificationResult {
  immediateConfig: SettingsConfig;
  appliedImmediately: string[];
  queuedCoolingOff: QueuedCoolingOffItem[];
  cancelledPendingKeys: string[];
}

const TIMESTRIPE_HORIZONS: readonly TimestripeHorizon[] = [
  'day',
  'week',
  'month',
  'quarter',
  'year',
  'none',
];

const FOUNDATION_KEYS = [
  'fledgling_pb_minutes_for_max',
  'fledgling_two_hour_blocks_for_max',
  'fledgling_dao_heart_avg_for_max',
  'fledgling_landmark_levels_for_max',
  'fledgling_surplus_qi_bonus',
  'immortal_pb_minutes_for_max',
  'immortal_dao_heart_avg_for_max',
  'immortal_landmark_levels_for_max',
] as const;

interface DiffTracker {
  immediateConfig: SettingsConfig;
  appliedImmediately: string[];
  queuedCoolingOff: QueuedCoolingOffItem[];
  cancelledPendingKeys: string[];
  queueLeaf(key: string, proposedValue: unknown, previousValue: unknown, reason: string): void;
  recordTightening(key: string): void;
  guardNumeric(
    key: string,
    loosenDir: 'raise' | 'lower',
    oldVal: number,
    newVal: number,
    revert: () => void,
    reason: string
  ): void;
  guardFlag(
    key: string,
    loosenWhenTrue: boolean,
    oldVal: boolean,
    newVal: boolean,
    revert: () => void,
    reason: string
  ): void;
}

function createDiffTracker(proposedCfg: SettingsConfig): DiffTracker {
  const immediateConfig: SettingsConfig = structuredClone(proposedCfg);
  const appliedImmediately: string[] = [];
  const queuedCoolingOff: QueuedCoolingOffItem[] = [];
  const cancelledPendingKeys: string[] = [];

  const queueLeaf = (key: string, proposedValue: unknown, previousValue: unknown, reason: string) => {
    queuedCoolingOff.push({
      setting_key: key,
      proposed_value: proposedValue,
      previous_value: previousValue,
      reason,
    });
  };

  const recordTightening = (key: string) => {
    appliedImmediately.push(key);
    cancelledPendingKeys.push(key);
  };

  const guardNumeric: DiffTracker['guardNumeric'] = (key, loosenDir, oldVal, newVal, revert, reason) => {
    const isLoosening = loosenDir === 'raise' ? newVal > oldVal : newVal < oldVal;
    const isTightening = loosenDir === 'raise' ? newVal < oldVal : newVal > oldVal;
    if (isLoosening) {
      revert();
      queueLeaf(key, newVal, oldVal, reason);
    } else if (isTightening) {
      recordTightening(key);
    }
  };

  const guardFlag: DiffTracker['guardFlag'] = (key, loosenWhenTrue, oldVal, newVal, revert, reason) => {
    if (oldVal === newVal) return;
    const isLoosening = loosenWhenTrue ? !oldVal && newVal : oldVal && !newVal;
    if (isLoosening) {
      revert();
      queueLeaf(key, newVal, oldVal, reason);
    } else {
      recordTightening(key);
    }
  };

  return {
    immediateConfig,
    appliedImmediately,
    queuedCoolingOff,
    cancelledPendingKeys,
    queueLeaf,
    recordTightening,
    guardNumeric,
    guardFlag,
  };
}

function bracketsEqual(a: readonly SeclusionBracket[], b: readonly SeclusionBracket[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.start_min !== y.start_min || x.end_min !== y.end_min || x.mult !== y.mult) {
      return false;
    }
  }
  return true;
}

/**
 * Returns true if `next` stone brackets increase Stone yield at ANY breakpoint in
 * union(old_breakpoints, new_breakpoints) U {max_breakpoint + 1} OR raise the terminal [last, ∞) slope.
 */
export function isStoneBracketsLoosening(
  oldBrackets: readonly SeclusionBracket[],
  newBrackets: readonly SeclusionBracket[]
): boolean {
  if (bracketsEqual(oldBrackets, newBrackets)) return false;

  const points = new Set<number>();
  let maxBp = 0;
  for (const b of [...oldBrackets, ...newBrackets]) {
    points.add(b.start_min);
    if (b.start_min > maxBp) maxBp = b.start_min;
    if (b.end_min !== null) {
      points.add(b.end_min);
      if (b.end_min > maxBp) maxBp = b.end_min;
    }
  }
  points.add(maxBp + 1);

  for (const p of points) {
    if (evaluateBracketIntegral(p, newBrackets) > evaluateBracketIntegral(p, oldBrackets) + 1e-9) {
      return true;
    }
  }

  const oldLastMult = oldBrackets[oldBrackets.length - 1]?.mult ?? 0;
  const newLastMult = newBrackets[newBrackets.length - 1]?.mult ?? 0;
  return newLastMult > oldLastMult + 1e-9;
}

function isActionRuleLoosening(oldRule: MohasbaActionRule, newRule: MohasbaActionRule): boolean {
  const oldGivesStones = oldRule.mode === 'QI_AND_STONES';
  const newGivesStones = newRule.mode === 'QI_AND_STONES';
  return (!oldGivesStones && newGivesStones) || (oldGivesStones && newGivesStones && newRule.base_stones > oldRule.base_stones);
}

function isActionRuleTightening(oldRule: MohasbaActionRule, newRule: MohasbaActionRule): boolean {
  const oldGivesStones = oldRule.mode === 'QI_AND_STONES';
  const newGivesStones = newRule.mode === 'QI_AND_STONES';
  return (oldGivesStones && !newGivesStones) || (oldGivesStones && newGivesStones && newRule.base_stones < oldRule.base_stones);
}

function classifyNovelGateAndManual(t: DiffTracker, oldCfg: SettingsConfig, proposedCfg: SettingsConfig): void {
  const { novel_gate: immGate } = t.immediateConfig;
  const oldGate = oldCfg.novel_gate;
  const newGate = proposedCfg.novel_gate;

  t.guardNumeric('novel_gate.grandfathered_until_chapter', 'raise', oldGate.grandfathered_until_chapter, newGate.grandfathered_until_chapter, () => { immGate.grandfathered_until_chapter = oldGate.grandfathered_until_chapter; }, 'raise_grandfathered_chapter');
  t.guardNumeric('novel_gate.single_chapter_cost', 'lower', oldGate.single_chapter_cost, newGate.single_chapter_cost, () => { immGate.single_chapter_cost = oldGate.single_chapter_cost; }, 'lower_single_chapter_cost');
  t.guardNumeric('novel_gate.bundle_5_cost', 'lower', oldGate.bundle_5_cost, newGate.bundle_5_cost, () => { immGate.bundle_5_cost = oldGate.bundle_5_cost; }, 'lower_bundle_5_cost');
  t.guardNumeric('novel_gate.bundle_10_cost', 'lower', oldGate.bundle_10_cost, newGate.bundle_10_cost, () => { immGate.bundle_10_cost = oldGate.bundle_10_cost; }, 'lower_bundle_10_cost');

  t.guardFlag('novel_gate.debt_enabled', true, oldGate.debt_enabled ?? true, newGate.debt_enabled ?? true, () => { immGate.debt_enabled = false; }, 'enable_emergency_borrowing');
  const oldDebtMax = oldGate.debt_max_total ?? 240;
  t.guardNumeric('novel_gate.debt_max_total', 'raise', oldDebtMax, newGate.debt_max_total ?? 240, () => { immGate.debt_max_total = oldDebtMax; }, 'raise_debt_max_total');
  const oldDebtDaily = oldGate.debt_daily_limit ?? 80;
  t.guardNumeric('novel_gate.debt_daily_limit', 'raise', oldDebtDaily, newGate.debt_daily_limit ?? 80, () => { immGate.debt_daily_limit = oldDebtDaily; }, 'raise_debt_daily_limit');
  const oldDebtSur = oldGate.debt_surcharge_pct ?? 20;
  t.guardNumeric('novel_gate.debt_surcharge_pct', 'lower', oldDebtSur, newGate.debt_surcharge_pct ?? 20, () => { immGate.debt_surcharge_pct = oldDebtSur; }, 'lower_debt_surcharge_pct');
  const oldWarmup = oldGate.debt_warmup_minutes ?? 30;
  t.guardNumeric('novel_gate.debt_warmup_minutes', 'lower', oldWarmup, newGate.debt_warmup_minutes ?? 30, () => { immGate.debt_warmup_minutes = oldWarmup; }, 'lower_debt_warmup_minutes');

  t.guardNumeric('manual.daily_stone_cap', 'raise', oldCfg.manual.daily_stone_cap, proposedCfg.manual.daily_stone_cap, () => { t.immediateConfig.manual.daily_stone_cap = oldCfg.manual.daily_stone_cap; }, 'raise_manual_daily_stone_cap');
}

function classifyToggl(t: DiffTracker, oldCfg: SettingsConfig, proposedCfg: SettingsConfig): void {
  const { toggl: immToggl } = t.immediateConfig;
  const oldToggl = oldCfg.toggl;
  const newToggl = proposedCfg.toggl;

  t.guardNumeric('toggl.quarantine_threshold_minutes', 'raise', oldToggl.quarantine_threshold_minutes, newToggl.quarantine_threshold_minutes, () => { immToggl.quarantine_threshold_minutes = oldToggl.quarantine_threshold_minutes; }, 'raise_quarantine_threshold');
  t.guardNumeric('toggl.stone_project_weight_cap', 'raise', oldToggl.stone_project_weight_cap, newToggl.stone_project_weight_cap, () => { immToggl.stone_project_weight_cap = oldToggl.stone_project_weight_cap; }, 'raise_stone_project_weight_cap');
  t.guardNumeric('toggl.micro_break_grace_minutes', 'raise', oldToggl.micro_break_grace_minutes, newToggl.micro_break_grace_minutes, () => { immToggl.micro_break_grace_minutes = oldToggl.micro_break_grace_minutes; }, 'raise_micro_break_grace');

  if (oldToggl.context_rule === 'same_project' && newToggl.context_rule === 'any_eligible_project') {
    immToggl.context_rule = 'same_project';
    t.queueLeaf('toggl.context_rule', 'any_eligible_project', 'same_project', 'relax_stitch_context_rule');
  } else if (oldToggl.context_rule === 'any_eligible_project' && newToggl.context_rule === 'same_project') {
    t.recordTightening('toggl.context_rule');
  }

  const projectKeys = new Set([...Object.keys(oldToggl.project_weights), ...Object.keys(newToggl.project_weights)]);
  for (const pid of projectKeys) {
    const oldHas = Object.prototype.hasOwnProperty.call(oldToggl.project_weights, pid);
    const oldEff = oldHas ? oldToggl.project_weights[pid]! : DEFAULT_TOGGL_PROJECT_WEIGHT;
    const newHas = Object.prototype.hasOwnProperty.call(newToggl.project_weights, pid);
    const newEff = newHas ? newToggl.project_weights[pid]! : DEFAULT_TOGGL_PROJECT_WEIGHT;
    const settingKey = `toggl.project_weights.${pid}`;
    if (newEff > oldEff + 1e-9) {
      if (oldHas) immToggl.project_weights[pid] = oldEff;
      else delete immToggl.project_weights[pid];
      t.queueLeaf(settingKey, newEff, oldEff, 'raise_toggl_project_weight');
    } else if (newEff < oldEff - 1e-9) {
      t.recordTightening(settingKey);
    }
  }

  if (isStoneBracketsLoosening(oldToggl.stone_brackets, newToggl.stone_brackets)) {
    immToggl.stone_brackets = structuredClone(oldToggl.stone_brackets);
    t.queueLeaf('toggl.stone_brackets', newToggl.stone_brackets, oldToggl.stone_brackets, 'raise_seclusion_stone_brackets');
  } else if (!bracketsEqual(oldToggl.stone_brackets, newToggl.stone_brackets)) {
    t.recordTightening('toggl.stone_brackets');
  }

  t.guardFlag('toggl.ice_breaker_enabled', true, oldToggl.ice_breaker_enabled ?? true, newToggl.ice_breaker_enabled ?? true, () => { immToggl.ice_breaker_enabled = false; }, 'enable_ice_breaker_bonus');
  const oldIbMin = oldToggl.ice_breaker_min_minutes ?? 25;
  t.guardNumeric('toggl.ice_breaker_min_minutes', 'lower', oldIbMin, newToggl.ice_breaker_min_minutes ?? 25, () => { immToggl.ice_breaker_min_minutes = oldIbMin; }, 'lower_ice_breaker_min_minutes');
  const oldIbStones = oldToggl.ice_breaker_stones ?? 15;
  t.guardNumeric('toggl.ice_breaker_stones', 'raise', oldIbStones, newToggl.ice_breaker_stones ?? 15, () => { immToggl.ice_breaker_stones = oldIbStones; }, 'raise_ice_breaker_stones');
}

function classifyTimestripeAndMohasba(t: DiffTracker, oldCfg: SettingsConfig, proposedCfg: SettingsConfig): void {
  for (const h of TIMESTRIPE_HORIZONS) {
    const oldStones = oldCfg.timestripe.horizon_bonuses[h].stones;
    const newStones = proposedCfg.timestripe.horizon_bonuses[h].stones;
    t.guardNumeric(`timestripe.horizon_bonuses.${h}.stones`, 'raise', oldStones, newStones, () => { t.immediateConfig.timestripe.horizon_bonuses[h].stones = oldStones; }, 'raise_timestripe_horizon_stones');
  }

  t.guardFlag('timestripe.parse_timestripe_durations', true, oldCfg.timestripe.parse_timestripe_durations, proposedCfg.timestripe.parse_timestripe_durations, () => { t.immediateConfig.timestripe.parse_timestripe_durations = false; }, 'enable_timestripe_duration_parsing');
  t.guardNumeric('timestripe.fallback_stones_per_min', 'raise', oldCfg.timestripe.fallback_stones_per_min, proposedCfg.timestripe.fallback_stones_per_min, () => { t.immediateConfig.timestripe.fallback_stones_per_min = oldCfg.timestripe.fallback_stones_per_min; }, 'raise_timestripe_fallback_stones');

  const actionIds = new Set([...Object.keys(oldCfg.mohasba.action_rules), ...Object.keys(proposedCfg.mohasba.action_rules)]);
  for (const aid of actionIds) {
    const oldRule = oldCfg.mohasba.action_rules[aid] ?? DEFAULT_MOHASBA_ACTION_RULE;
    const newRule = proposedCfg.mohasba.action_rules[aid] ?? DEFAULT_MOHASBA_ACTION_RULE;
    const key = `mohasba.action_rules.${aid}.mode_and_stones`;
    if (isActionRuleLoosening(oldRule, newRule)) {
      t.immediateConfig.mohasba.action_rules[aid] = {
        mode: oldRule.mode,
        base_stones: oldRule.base_stones,
        base_qi: newRule.base_qi,
        dao_heart_enabled: newRule.dao_heart_enabled,
      };
      t.queueLeaf(key, { mode: newRule.mode, base_stones: newRule.base_stones }, { mode: oldRule.mode, base_stones: oldRule.base_stones }, 'raise_mohasba_action_stones');
    } else if (isActionRuleTightening(oldRule, newRule)) {
      t.recordTightening(key);
    }
  }
}

function classifySectAndTribulation(t: DiffTracker, oldCfg: SettingsConfig, proposedCfg: SettingsConfig): void {
  const oldSect = oldCfg.sect ?? DEFAULT_SECT_CONFIG;
  const newSect = proposedCfg.sect ?? DEFAULT_SECT_CONFIG;
  t.guardNumeric('sect.daily_stones_reward', 'raise', oldSect.daily_stones_reward, newSect.daily_stones_reward, () => { t.immediateConfig.sect.daily_stones_reward = oldSect.daily_stones_reward; }, 'raise_sect_daily_stones_reward');
  t.guardNumeric('sect.weekly_stones_reward', 'raise', oldSect.weekly_stones_reward, newSect.weekly_stones_reward, () => { t.immediateConfig.sect.weekly_stones_reward = oldSect.weekly_stones_reward; }, 'raise_sect_weekly_stones_reward');
  const oldHeavy = oldSect.heavy_project_min_weight ?? DEFAULT_SECT_CONFIG.heavy_project_min_weight;
  t.guardNumeric('sect.heavy_project_min_weight', 'lower', oldHeavy, newSect.heavy_project_min_weight ?? DEFAULT_SECT_CONFIG.heavy_project_min_weight, () => { t.immediateConfig.sect.heavy_project_min_weight = oldHeavy; }, 'lower_sect_heavy_project_weight');

  const oldTrib = oldCfg.tribulation ?? DEFAULT_TRIBULATION_CONFIG;
  const newTrib = proposedCfg.tribulation ?? DEFAULT_TRIBULATION_CONFIG;
  t.guardFlag('tribulation.enabled', false, oldTrib.enabled, newTrib.enabled, () => { t.immediateConfig.tribulation.enabled = true; }, 'disable_tribulation');
  t.guardNumeric('tribulation.daily_min_minutes', 'lower', oldTrib.daily_min_minutes, newTrib.daily_min_minutes, () => { t.immediateConfig.tribulation.daily_min_minutes = oldTrib.daily_min_minutes; }, 'lower_tribulation_min_minutes');

  const oldRestSet = new Set(oldTrib.rest_days ?? []);
  const newRestArr = Array.from(new Set(newTrib.rest_days ?? [])).sort((a, b) => a - b);
  const addsNewRestDay = newRestArr.some((d) => !oldRestSet.has(d));
  const removesRestDay = (oldTrib.rest_days ?? []).some((d) => !newRestArr.includes(d));
  if (addsNewRestDay) {
    t.immediateConfig.tribulation.rest_days = (oldTrib.rest_days ?? []).filter((d) => newRestArr.includes(d));
    t.queueLeaf('tribulation.rest_days', newRestArr, oldTrib.rest_days ?? [], 'add_tribulation_rest_day');
  } else if (removesRestDay) {
    t.recordTightening('tribulation.rest_days');
  }

  t.guardNumeric('tribulation.max_stone_penalty', 'lower', oldTrib.max_stone_penalty, newTrib.max_stone_penalty, () => { t.immediateConfig.tribulation.max_stone_penalty = oldTrib.max_stone_penalty; }, 'lower_tribulation_stone_penalty');
  t.guardNumeric('tribulation.max_qi_penalty', 'lower', oldTrib.max_qi_penalty, newTrib.max_qi_penalty, () => { t.immediateConfig.tribulation.max_qi_penalty = oldTrib.max_qi_penalty; }, 'lower_tribulation_qi_penalty');
  t.guardNumeric('tribulation.max_dao_heart_debuff', 'lower', oldTrib.max_dao_heart_debuff, newTrib.max_dao_heart_debuff, () => { t.immediateConfig.tribulation.max_dao_heart_debuff = oldTrib.max_dao_heart_debuff; }, 'lower_tribulation_dao_debuff');
  const oldGraceMax = oldTrib.grace_pass_max_bank ?? DEFAULT_TRIBULATION_CONFIG.grace_pass_max_bank;
  t.guardNumeric('tribulation.grace_pass_max_bank', 'raise', oldGraceMax, newTrib.grace_pass_max_bank ?? DEFAULT_TRIBULATION_CONFIG.grace_pass_max_bank, () => { t.immediateConfig.tribulation.grace_pass_max_bank = oldGraceMax; }, 'raise_grace_pass_max_bank');
}

function classifyPavilionAndInnerWorld(t: DiffTracker, oldCfg: SettingsConfig, proposedCfg: SettingsConfig): void {
  const oldPav = oldCfg.pavilion ?? DEFAULT_PAVILION_CONFIG;
  const newPav = proposedCfg.pavilion ?? DEFAULT_PAVILION_CONFIG;
  const oldCap = oldPav.meridian_elixir_qi_cap ?? DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap;
  t.guardNumeric('pavilion.meridian_elixir_qi_cap', 'raise', oldCap, newPav.meridian_elixir_qi_cap ?? DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap, () => { t.immediateConfig.pavilion.meridian_elixir_qi_cap = oldCap; }, 'raise_meridian_elixir_qi_cap');

  for (const item of PAVILION_CATALOG) {
    const oldItem = oldPav.items?.[item.id];
    const newItem = newPav.items?.[item.id];
    const oldCost = oldItem?.cost_stones ?? item.defaultCostStones;
    const newCost = newItem?.cost_stones ?? item.defaultCostStones;
    t.guardNumeric(
      `pavilion.items.${item.id}.cost_stones`,
      'lower',
      oldCost,
      newCost,
      () => {
        t.immediateConfig.pavilion.items[item.id] = {
          enabled: newItem?.enabled ?? oldItem?.enabled ?? true,
          cost_stones: oldCost,
        };
      },
      `lower_pavilion_${item.id}_cost`
    );
  }

  const oldIw = oldCfg.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;
  const newIw = proposedCfg.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;
  t.guardFlag('inner_world.foundation_gates_enabled', false, oldIw.foundation_gates_enabled, newIw.foundation_gates_enabled, () => { t.immediateConfig.inner_world.foundation_gates_enabled = true; }, 'disable_foundation_gates');
  t.guardNumeric('inner_world.refine_cost_per_delta_fledgling', 'lower', oldIw.refine_cost_per_delta_fledgling, newIw.refine_cost_per_delta_fledgling, () => { t.immediateConfig.inner_world.refine_cost_per_delta_fledgling = oldIw.refine_cost_per_delta_fledgling; }, 'lower_refine_cost_fledgling');
  t.guardNumeric('inner_world.refine_cost_per_delta_immortal', 'lower', oldIw.refine_cost_per_delta_immortal, newIw.refine_cost_per_delta_immortal, () => { t.immediateConfig.inner_world.refine_cost_per_delta_immortal = oldIw.refine_cost_per_delta_immortal; }, 'lower_refine_cost_immortal');

  const oldF = oldIw.foundation ?? DEFAULT_INNER_WORLD_CONFIG.foundation;
  const newF = newIw.foundation ?? DEFAULT_INNER_WORLD_CONFIG.foundation;
  for (const fk of FOUNDATION_KEYS) {
    t.guardNumeric(`inner_world.foundation.${fk}`, 'lower', oldF[fk], newF[fk], () => { t.immediateConfig.inner_world.foundation[fk] = oldF[fk]; }, `lower_inner_world_${fk}`);
  }
}

/**
 * Authoritative Full-Economy 24h Cooling-Off Classifier (FR-12 + Stage 3 Option A + Stage 4-5 §2.2).
 * When `gateInitialized === false`, all validated edits apply immediately.
 * When `gateInitialized === true`, loosening edits on any Stone-earning or gate-protection leaf are
 * withheld from `immediateConfig` and returned in `queuedCoolingOff`, while tightening/non-economic
 * edits apply immediately (and tightening edits auto-cancel any pending loosening on that key).
 */
export function classifySettingsDiff(
  oldCfg: SettingsConfig,
  proposedCfg: SettingsConfig,
  gateInitialized: boolean
): CoolingOffClassificationResult {
  const tracker = createDiffTracker(proposedCfg);

  if (!gateInitialized) {
    return {
      immediateConfig: tracker.immediateConfig,
      appliedImmediately: ['initial_setup'],
      queuedCoolingOff: [],
      cancelledPendingKeys: [],
    };
  }

  if (proposedCfg.account.iana_timezone !== oldCfg.account.iana_timezone) {
    tracker.immediateConfig.account.iana_timezone = oldCfg.account.iana_timezone;
    tracker.queueLeaf(
      'account.iana_timezone',
      proposedCfg.account.iana_timezone,
      oldCfg.account.iana_timezone,
      'timezone_change_prevents_cap_hopping'
    );
  }

  classifyNovelGateAndManual(tracker, oldCfg, proposedCfg);
  classifyToggl(tracker, oldCfg, proposedCfg);
  classifyTimestripeAndMohasba(tracker, oldCfg, proposedCfg);
  classifySectAndTribulation(tracker, oldCfg, proposedCfg);
  classifyPavilionAndInnerWorld(tracker, oldCfg, proposedCfg);

  return {
    immediateConfig: tracker.immediateConfig,
    appliedImmediately: tracker.appliedImmediately,
    queuedCoolingOff: tracker.queuedCoolingOff,
    cancelledPendingKeys: tracker.cancelledPendingKeys,
  };
}
