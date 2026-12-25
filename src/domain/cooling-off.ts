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
    const oldVal = evaluateBracketIntegral(p, oldBrackets);
    const newVal = evaluateBracketIntegral(p, newBrackets);
    if (newVal > oldVal + 1e-9) {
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

  if (!oldGivesStones && newGivesStones) {
    return true;
  }
  if (oldGivesStones && newGivesStones && newRule.base_stones > oldRule.base_stones) {
    return true;
  }
  return false;
}

function isActionRuleTightening(oldRule: MohasbaActionRule, newRule: MohasbaActionRule): boolean {
  const oldGivesStones = oldRule.mode === 'QI_AND_STONES';
  const newGivesStones = newRule.mode === 'QI_AND_STONES';

  if (oldGivesStones && !newGivesStones) {
    return true;
  }
  if (oldGivesStones && newGivesStones && newRule.base_stones < oldRule.base_stones) {
    return true;
  }
  return false;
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
  const immediateConfig: SettingsConfig = structuredClone(proposedCfg);

  if (!gateInitialized) {
    return {
      immediateConfig,
      appliedImmediately: ['initial_setup'],
      queuedCoolingOff: [],
      cancelledPendingKeys: [],
    };
  }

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

  // 1. Account timezone (any change after gate_initialized queues 24h)
  if (proposedCfg.account.iana_timezone !== oldCfg.account.iana_timezone) {
    immediateConfig.account.iana_timezone = oldCfg.account.iana_timezone;
    queueLeaf(
      'account.iana_timezone',
      proposedCfg.account.iana_timezone,
      oldCfg.account.iana_timezone,
      'timezone_change_prevents_cap_hopping'
    );
  }

  // 2. Novel gate parameters
  if (proposedCfg.novel_gate.grandfathered_until_chapter > oldCfg.novel_gate.grandfathered_until_chapter) {
    immediateConfig.novel_gate.grandfathered_until_chapter = oldCfg.novel_gate.grandfathered_until_chapter;
    queueLeaf(
      'novel_gate.grandfathered_until_chapter',
      proposedCfg.novel_gate.grandfathered_until_chapter,
      oldCfg.novel_gate.grandfathered_until_chapter,
      'raise_grandfathered_chapter'
    );
  } else if (proposedCfg.novel_gate.grandfathered_until_chapter < oldCfg.novel_gate.grandfathered_until_chapter) {
    appliedImmediately.push('novel_gate.grandfathered_until_chapter');
    cancelledPendingKeys.push('novel_gate.grandfathered_until_chapter');
  }

  if (proposedCfg.novel_gate.single_chapter_cost < oldCfg.novel_gate.single_chapter_cost) {
    immediateConfig.novel_gate.single_chapter_cost = oldCfg.novel_gate.single_chapter_cost;
    queueLeaf(
      'novel_gate.single_chapter_cost',
      proposedCfg.novel_gate.single_chapter_cost,
      oldCfg.novel_gate.single_chapter_cost,
      'lower_single_chapter_cost'
    );
  } else if (proposedCfg.novel_gate.single_chapter_cost > oldCfg.novel_gate.single_chapter_cost) {
    appliedImmediately.push('novel_gate.single_chapter_cost');
    cancelledPendingKeys.push('novel_gate.single_chapter_cost');
  }

  if (proposedCfg.novel_gate.bundle_5_cost < oldCfg.novel_gate.bundle_5_cost) {
    immediateConfig.novel_gate.bundle_5_cost = oldCfg.novel_gate.bundle_5_cost;
    queueLeaf(
      'novel_gate.bundle_5_cost',
      proposedCfg.novel_gate.bundle_5_cost,
      oldCfg.novel_gate.bundle_5_cost,
      'lower_bundle_5_cost'
    );
  } else if (proposedCfg.novel_gate.bundle_5_cost > oldCfg.novel_gate.bundle_5_cost) {
    appliedImmediately.push('novel_gate.bundle_5_cost');
    cancelledPendingKeys.push('novel_gate.bundle_5_cost');
  }

  if (proposedCfg.novel_gate.bundle_10_cost < oldCfg.novel_gate.bundle_10_cost) {
    immediateConfig.novel_gate.bundle_10_cost = oldCfg.novel_gate.bundle_10_cost;
    queueLeaf(
      'novel_gate.bundle_10_cost',
      proposedCfg.novel_gate.bundle_10_cost,
      oldCfg.novel_gate.bundle_10_cost,
      'lower_bundle_10_cost'
    );
  } else if (proposedCfg.novel_gate.bundle_10_cost > oldCfg.novel_gate.bundle_10_cost) {
    appliedImmediately.push('novel_gate.bundle_10_cost');
    cancelledPendingKeys.push('novel_gate.bundle_10_cost');
  }

  // 2b. Controlled Emergency Borrowing guardrails (loosening requires 24h cooling-off)
  const oldDebtEnabled = oldCfg.novel_gate.debt_enabled ?? true;
  const newDebtEnabled = proposedCfg.novel_gate.debt_enabled ?? true;
  if (!oldDebtEnabled && newDebtEnabled) {
    immediateConfig.novel_gate.debt_enabled = false;
    queueLeaf('novel_gate.debt_enabled', true, false, 'enable_emergency_borrowing');
  } else if (oldDebtEnabled && !newDebtEnabled) {
    appliedImmediately.push('novel_gate.debt_enabled');
    cancelledPendingKeys.push('novel_gate.debt_enabled');
  }

  const oldDebtMax = oldCfg.novel_gate.debt_max_total ?? 240;
  const newDebtMax = proposedCfg.novel_gate.debt_max_total ?? 240;
  if (newDebtMax > oldDebtMax) {
    immediateConfig.novel_gate.debt_max_total = oldDebtMax;
    queueLeaf('novel_gate.debt_max_total', newDebtMax, oldDebtMax, 'raise_debt_max_total');
  } else if (newDebtMax < oldDebtMax) {
    appliedImmediately.push('novel_gate.debt_max_total');
    cancelledPendingKeys.push('novel_gate.debt_max_total');
  }

  const oldDebtDaily = oldCfg.novel_gate.debt_daily_limit ?? 80;
  const newDebtDaily = proposedCfg.novel_gate.debt_daily_limit ?? 80;
  if (newDebtDaily > oldDebtDaily) {
    immediateConfig.novel_gate.debt_daily_limit = oldDebtDaily;
    queueLeaf('novel_gate.debt_daily_limit', newDebtDaily, oldDebtDaily, 'raise_debt_daily_limit');
  } else if (newDebtDaily < oldDebtDaily) {
    appliedImmediately.push('novel_gate.debt_daily_limit');
    cancelledPendingKeys.push('novel_gate.debt_daily_limit');
  }

  const oldDebtSur = oldCfg.novel_gate.debt_surcharge_pct ?? 20;
  const newDebtSur = proposedCfg.novel_gate.debt_surcharge_pct ?? 20;
  if (newDebtSur < oldDebtSur) {
    immediateConfig.novel_gate.debt_surcharge_pct = oldDebtSur;
    queueLeaf('novel_gate.debt_surcharge_pct', newDebtSur, oldDebtSur, 'lower_debt_surcharge_pct');
  } else if (newDebtSur > oldDebtSur) {
    appliedImmediately.push('novel_gate.debt_surcharge_pct');
    cancelledPendingKeys.push('novel_gate.debt_surcharge_pct');
  }

  const oldWarmupMin = oldCfg.novel_gate.debt_warmup_minutes ?? 30;
  const newWarmupMin = proposedCfg.novel_gate.debt_warmup_minutes ?? 30;
  if (newWarmupMin < oldWarmupMin) {
    immediateConfig.novel_gate.debt_warmup_minutes = oldWarmupMin;
    queueLeaf('novel_gate.debt_warmup_minutes', newWarmupMin, oldWarmupMin, 'lower_debt_warmup_minutes');
  } else if (newWarmupMin > oldWarmupMin) {
    appliedImmediately.push('novel_gate.debt_warmup_minutes');
    cancelledPendingKeys.push('novel_gate.debt_warmup_minutes');
  }

  // 3. Manual daily stone cap
  if (proposedCfg.manual.daily_stone_cap > oldCfg.manual.daily_stone_cap) {
    immediateConfig.manual.daily_stone_cap = oldCfg.manual.daily_stone_cap;
    queueLeaf(
      'manual.daily_stone_cap',
      proposedCfg.manual.daily_stone_cap,
      oldCfg.manual.daily_stone_cap,
      'raise_manual_daily_stone_cap'
    );
  } else if (proposedCfg.manual.daily_stone_cap < oldCfg.manual.daily_stone_cap) {
    appliedImmediately.push('manual.daily_stone_cap');
    cancelledPendingKeys.push('manual.daily_stone_cap');
  }

  // 4. Toggl parameters (FR-12 locked direction: raising quarantine_threshold = loosening)
  if (proposedCfg.toggl.quarantine_threshold_minutes > oldCfg.toggl.quarantine_threshold_minutes) {
    immediateConfig.toggl.quarantine_threshold_minutes = oldCfg.toggl.quarantine_threshold_minutes;
    queueLeaf(
      'toggl.quarantine_threshold_minutes',
      proposedCfg.toggl.quarantine_threshold_minutes,
      oldCfg.toggl.quarantine_threshold_minutes,
      'raise_quarantine_threshold'
    );
  } else if (proposedCfg.toggl.quarantine_threshold_minutes < oldCfg.toggl.quarantine_threshold_minutes) {
    appliedImmediately.push('toggl.quarantine_threshold_minutes');
    cancelledPendingKeys.push('toggl.quarantine_threshold_minutes');
  }

  if (proposedCfg.toggl.stone_project_weight_cap > oldCfg.toggl.stone_project_weight_cap) {
    immediateConfig.toggl.stone_project_weight_cap = oldCfg.toggl.stone_project_weight_cap;
    queueLeaf(
      'toggl.stone_project_weight_cap',
      proposedCfg.toggl.stone_project_weight_cap,
      oldCfg.toggl.stone_project_weight_cap,
      'raise_stone_project_weight_cap'
    );
  } else if (proposedCfg.toggl.stone_project_weight_cap < oldCfg.toggl.stone_project_weight_cap) {
    appliedImmediately.push('toggl.stone_project_weight_cap');
    cancelledPendingKeys.push('toggl.stone_project_weight_cap');
  }

  if (proposedCfg.toggl.micro_break_grace_minutes > oldCfg.toggl.micro_break_grace_minutes) {
    immediateConfig.toggl.micro_break_grace_minutes = oldCfg.toggl.micro_break_grace_minutes;
    queueLeaf(
      'toggl.micro_break_grace_minutes',
      proposedCfg.toggl.micro_break_grace_minutes,
      oldCfg.toggl.micro_break_grace_minutes,
      'raise_micro_break_grace'
    );
  } else if (proposedCfg.toggl.micro_break_grace_minutes < oldCfg.toggl.micro_break_grace_minutes) {
    appliedImmediately.push('toggl.micro_break_grace_minutes');
    cancelledPendingKeys.push('toggl.micro_break_grace_minutes');
  }

  if (oldCfg.toggl.context_rule === 'same_project' && proposedCfg.toggl.context_rule === 'any_eligible_project') {
    immediateConfig.toggl.context_rule = 'same_project';
    queueLeaf(
      'toggl.context_rule',
      'any_eligible_project',
      'same_project',
      'relax_stitch_context_rule'
    );
  } else if (oldCfg.toggl.context_rule === 'any_eligible_project' && proposedCfg.toggl.context_rule === 'same_project') {
    appliedImmediately.push('toggl.context_rule');
    cancelledPendingKeys.push('toggl.context_rule');
  }

  // 4b. Toggl dynamic project weights diffed strictly over union(keys(old), keys(new))
  const projectKeys = new Set([
    ...Object.keys(oldCfg.toggl.project_weights),
    ...Object.keys(proposedCfg.toggl.project_weights),
  ]);
  for (const pid of projectKeys) {
    const oldHas = Object.prototype.hasOwnProperty.call(oldCfg.toggl.project_weights, pid);
    const oldEff = oldHas ? oldCfg.toggl.project_weights[pid]! : DEFAULT_TOGGL_PROJECT_WEIGHT;
    const newHas = Object.prototype.hasOwnProperty.call(proposedCfg.toggl.project_weights, pid);
    const newEff = newHas ? proposedCfg.toggl.project_weights[pid]! : DEFAULT_TOGGL_PROJECT_WEIGHT;

    const settingKey = `toggl.project_weights.${pid}`;
    if (newEff > oldEff + 1e-9) {
      if (oldHas) {
        immediateConfig.toggl.project_weights[pid] = oldEff;
      } else {
        delete immediateConfig.toggl.project_weights[pid];
      }
      queueLeaf(settingKey, newEff, oldEff, 'raise_toggl_project_weight');
    } else if (newEff < oldEff - 1e-9) {
      appliedImmediately.push(settingKey);
      cancelledPendingKeys.push(settingKey);
    }
  }

  // 4c. Toggl stone_brackets (independent from qi_brackets which stay strictly immediate)
  if (isStoneBracketsLoosening(oldCfg.toggl.stone_brackets, proposedCfg.toggl.stone_brackets)) {
    immediateConfig.toggl.stone_brackets = structuredClone(oldCfg.toggl.stone_brackets);
    queueLeaf(
      'toggl.stone_brackets',
      proposedCfg.toggl.stone_brackets,
      oldCfg.toggl.stone_brackets,
      'raise_seclusion_stone_brackets'
    );
  } else if (!bracketsEqual(oldCfg.toggl.stone_brackets, proposedCfg.toggl.stone_brackets)) {
    appliedImmediately.push('toggl.stone_brackets');
    cancelledPendingKeys.push('toggl.stone_brackets');
  }

  // 4d. Ice-Breaker Bonus guardrails (loosening queues 24h)
  const oldIbEnabled = oldCfg.toggl.ice_breaker_enabled ?? true;
  const newIbEnabled = proposedCfg.toggl.ice_breaker_enabled ?? true;
  if (!oldIbEnabled && newIbEnabled) {
    immediateConfig.toggl.ice_breaker_enabled = false;
    queueLeaf('toggl.ice_breaker_enabled', true, false, 'enable_ice_breaker_bonus');
  } else if (oldIbEnabled && !newIbEnabled) {
    appliedImmediately.push('toggl.ice_breaker_enabled');
    cancelledPendingKeys.push('toggl.ice_breaker_enabled');
  }

  const oldIbMin = oldCfg.toggl.ice_breaker_min_minutes ?? 25;
  const newIbMin = proposedCfg.toggl.ice_breaker_min_minutes ?? 25;
  if (newIbMin < oldIbMin) {
    immediateConfig.toggl.ice_breaker_min_minutes = oldIbMin;
    queueLeaf('toggl.ice_breaker_min_minutes', newIbMin, oldIbMin, 'lower_ice_breaker_min_minutes');
  } else if (newIbMin > oldIbMin) {
    appliedImmediately.push('toggl.ice_breaker_min_minutes');
    cancelledPendingKeys.push('toggl.ice_breaker_min_minutes');
  }

  const oldIbStones = oldCfg.toggl.ice_breaker_stones ?? 15;
  const newIbStones = proposedCfg.toggl.ice_breaker_stones ?? 15;
  if (newIbStones > oldIbStones) {
    immediateConfig.toggl.ice_breaker_stones = oldIbStones;
    queueLeaf('toggl.ice_breaker_stones', newIbStones, oldIbStones, 'raise_ice_breaker_stones');
  } else if (newIbStones < oldIbStones) {
    appliedImmediately.push('toggl.ice_breaker_stones');
    cancelledPendingKeys.push('toggl.ice_breaker_stones');
  }

  // 5. Timestripe horizon stone bonuses (leaf-isolated from .qi) & duration fallback
  for (const h of TIMESTRIPE_HORIZONS) {
    const oldStones = oldCfg.timestripe.horizon_bonuses[h].stones;
    const newStones = proposedCfg.timestripe.horizon_bonuses[h].stones;
    const key = `timestripe.horizon_bonuses.${h}.stones`;

    if (newStones > oldStones) {
      immediateConfig.timestripe.horizon_bonuses[h].stones = oldStones;
      queueLeaf(key, newStones, oldStones, 'raise_timestripe_horizon_stones');
    } else if (newStones < oldStones) {
      appliedImmediately.push(key);
      cancelledPendingKeys.push(key);
    }
  }

  if (!oldCfg.timestripe.parse_timestripe_durations && proposedCfg.timestripe.parse_timestripe_durations) {
    immediateConfig.timestripe.parse_timestripe_durations = false;
    queueLeaf(
      'timestripe.parse_timestripe_durations',
      true,
      false,
      'enable_timestripe_duration_parsing'
    );
  } else if (oldCfg.timestripe.parse_timestripe_durations && !proposedCfg.timestripe.parse_timestripe_durations) {
    appliedImmediately.push('timestripe.parse_timestripe_durations');
    cancelledPendingKeys.push('timestripe.parse_timestripe_durations');
  }

  if (proposedCfg.timestripe.fallback_stones_per_min > oldCfg.timestripe.fallback_stones_per_min) {
    immediateConfig.timestripe.fallback_stones_per_min = oldCfg.timestripe.fallback_stones_per_min;
    queueLeaf(
      'timestripe.fallback_stones_per_min',
      proposedCfg.timestripe.fallback_stones_per_min,
      oldCfg.timestripe.fallback_stones_per_min,
      'raise_timestripe_fallback_stones'
    );
  } else if (proposedCfg.timestripe.fallback_stones_per_min < oldCfg.timestripe.fallback_stones_per_min) {
    appliedImmediately.push('timestripe.fallback_stones_per_min');
    cancelledPendingKeys.push('timestripe.fallback_stones_per_min');
  }

  // 6. Mohasba dynamic action_rules diffed strictly over union(keys(old), keys(new))
  // Leaf-isolated: mode + base_stones queue via .mode_and_stones while base_qi & dao_heart_enabled apply immediately!
  const actionIds = new Set([
    ...Object.keys(oldCfg.mohasba.action_rules),
    ...Object.keys(proposedCfg.mohasba.action_rules),
  ]);
  for (const aid of actionIds) {
    const oldRule = oldCfg.mohasba.action_rules[aid] ?? DEFAULT_MOHASBA_ACTION_RULE;
    const newRule = proposedCfg.mohasba.action_rules[aid] ?? DEFAULT_MOHASBA_ACTION_RULE;
    const key = `mohasba.action_rules.${aid}.mode_and_stones`;

    if (isActionRuleLoosening(oldRule, newRule)) {
      // Keep immediate edits to base_qi & dao_heart_enabled, revert only mode & base_stones!
      immediateConfig.mohasba.action_rules[aid] = {
        mode: oldRule.mode,
        base_stones: oldRule.base_stones,
        base_qi: newRule.base_qi,
        dao_heart_enabled: newRule.dao_heart_enabled,
      };
      queueLeaf(
        key,
        { mode: newRule.mode, base_stones: newRule.base_stones },
        { mode: oldRule.mode, base_stones: oldRule.base_stones },
        'raise_mohasba_action_stones'
      );
    } else if (isActionRuleTightening(oldRule, newRule)) {
      appliedImmediately.push(key);
      cancelledPendingKeys.push(key);
    }
  }

  // 7. Sect mission Spirit Stone rewards (guarded under 24h Cooling-Off when gate_initialized)
  const oldSect = oldCfg.sect ?? DEFAULT_SECT_CONFIG;
  const newSect = proposedCfg.sect ?? DEFAULT_SECT_CONFIG;
  if (newSect.daily_stones_reward > oldSect.daily_stones_reward) {
    immediateConfig.sect.daily_stones_reward = oldSect.daily_stones_reward;
    queueLeaf(
      'sect.daily_stones_reward',
      newSect.daily_stones_reward,
      oldSect.daily_stones_reward,
      'raise_sect_daily_stones_reward'
    );
  } else if (newSect.daily_stones_reward < oldSect.daily_stones_reward) {
    appliedImmediately.push('sect.daily_stones_reward');
    cancelledPendingKeys.push('sect.daily_stones_reward');
  }

  if (newSect.weekly_stones_reward > oldSect.weekly_stones_reward) {
    immediateConfig.sect.weekly_stones_reward = oldSect.weekly_stones_reward;
    queueLeaf(
      'sect.weekly_stones_reward',
      newSect.weekly_stones_reward,
      oldSect.weekly_stones_reward,
      'raise_sect_weekly_stones_reward'
    );
  } else if (newSect.weekly_stones_reward < oldSect.weekly_stones_reward) {
    appliedImmediately.push('sect.weekly_stones_reward');
    cancelledPendingKeys.push('sect.weekly_stones_reward');
  }

  // 7b. Sect heavy project weight threshold (lowering makes mission easier -> 24h cooling-off)
  const oldHeavyWeight = oldSect.heavy_project_min_weight ?? DEFAULT_SECT_CONFIG.heavy_project_min_weight;
  const newHeavyWeight = newSect.heavy_project_min_weight ?? DEFAULT_SECT_CONFIG.heavy_project_min_weight;
  if (newHeavyWeight < oldHeavyWeight) {
    immediateConfig.sect.heavy_project_min_weight = oldHeavyWeight;
    queueLeaf('sect.heavy_project_min_weight', newHeavyWeight, oldHeavyWeight, 'lower_sect_heavy_project_weight');
  } else if (newHeavyWeight > oldHeavyWeight) {
    appliedImmediately.push('sect.heavy_project_min_weight');
    cancelledPendingKeys.push('sect.heavy_project_min_weight');
  }

  // 8. Tribulation weakening (disabling, lowering daily_min_minutes, adding any rest_day via set-difference, or lowering penalties)
  const oldTrib = oldCfg.tribulation ?? DEFAULT_TRIBULATION_CONFIG;
  const newTrib = proposedCfg.tribulation ?? DEFAULT_TRIBULATION_CONFIG;
  if (oldTrib.enabled && !newTrib.enabled) {
    immediateConfig.tribulation.enabled = true;
    queueLeaf('tribulation.enabled', false, true, 'disable_tribulation');
  } else if (!oldTrib.enabled && newTrib.enabled) {
    appliedImmediately.push('tribulation.enabled');
    cancelledPendingKeys.push('tribulation.enabled');
  }

  if (newTrib.daily_min_minutes < oldTrib.daily_min_minutes) {
    immediateConfig.tribulation.daily_min_minutes = oldTrib.daily_min_minutes;
    queueLeaf('tribulation.daily_min_minutes', newTrib.daily_min_minutes, oldTrib.daily_min_minutes, 'lower_tribulation_min_minutes');
  } else if (newTrib.daily_min_minutes > oldTrib.daily_min_minutes) {
    appliedImmediately.push('tribulation.daily_min_minutes');
    cancelledPendingKeys.push('tribulation.daily_min_minutes');
  }

  // Set-difference guard prevents [5] -> [6] day-swap bypass
  const oldRestSet = new Set(oldTrib.rest_days ?? []);
  const newRestArr = Array.from(new Set(newTrib.rest_days ?? [])).sort((a, b) => a - b);
  const addsNewRestDay = newRestArr.some((d) => !oldRestSet.has(d));
  const removesRestDay = (oldTrib.rest_days ?? []).some((d) => !newRestArr.includes(d));
  if (addsNewRestDay) {
    immediateConfig.tribulation.rest_days = (oldTrib.rest_days ?? []).filter((d) => newRestArr.includes(d));
    queueLeaf('tribulation.rest_days', newRestArr, oldTrib.rest_days ?? [], 'add_tribulation_rest_day');
  } else if (removesRestDay) {
    appliedImmediately.push('tribulation.rest_days');
    cancelledPendingKeys.push('tribulation.rest_days');
  }

  if (newTrib.max_stone_penalty < oldTrib.max_stone_penalty) {
    immediateConfig.tribulation.max_stone_penalty = oldTrib.max_stone_penalty;
    queueLeaf('tribulation.max_stone_penalty', newTrib.max_stone_penalty, oldTrib.max_stone_penalty, 'lower_tribulation_stone_penalty');
  } else if (newTrib.max_stone_penalty > oldTrib.max_stone_penalty) {
    appliedImmediately.push('tribulation.max_stone_penalty');
    cancelledPendingKeys.push('tribulation.max_stone_penalty');
  }

  if (newTrib.max_qi_penalty < oldTrib.max_qi_penalty) {
    immediateConfig.tribulation.max_qi_penalty = oldTrib.max_qi_penalty;
    queueLeaf('tribulation.max_qi_penalty', newTrib.max_qi_penalty, oldTrib.max_qi_penalty, 'lower_tribulation_qi_penalty');
  } else if (newTrib.max_qi_penalty > oldTrib.max_qi_penalty) {
    appliedImmediately.push('tribulation.max_qi_penalty');
    cancelledPendingKeys.push('tribulation.max_qi_penalty');
  }

  if (newTrib.max_dao_heart_debuff < oldTrib.max_dao_heart_debuff) {
    immediateConfig.tribulation.max_dao_heart_debuff = oldTrib.max_dao_heart_debuff;
    queueLeaf('tribulation.max_dao_heart_debuff', newTrib.max_dao_heart_debuff, oldTrib.max_dao_heart_debuff, 'lower_tribulation_dao_debuff');
  } else if (newTrib.max_dao_heart_debuff > oldTrib.max_dao_heart_debuff) {
    appliedImmediately.push('tribulation.max_dao_heart_debuff');
    cancelledPendingKeys.push('tribulation.max_dao_heart_debuff');
  }

  const oldGraceMax = oldTrib.grace_pass_max_bank ?? DEFAULT_TRIBULATION_CONFIG.grace_pass_max_bank;
  const newGraceMax = newTrib.grace_pass_max_bank ?? DEFAULT_TRIBULATION_CONFIG.grace_pass_max_bank;
  if (newGraceMax > oldGraceMax) {
    immediateConfig.tribulation.grace_pass_max_bank = oldGraceMax;
    queueLeaf('tribulation.grace_pass_max_bank', newGraceMax, oldGraceMax, 'raise_grace_pass_max_bank');
  } else if (newGraceMax < oldGraceMax) {
    appliedImmediately.push('tribulation.grace_pass_max_bank');
    cancelledPendingKeys.push('tribulation.grace_pass_max_bank');
  }

  // 9. Pavilion costs & Meridian Elixir Qi cap
  const oldPav = oldCfg.pavilion ?? DEFAULT_PAVILION_CONFIG;
  const newPav = proposedCfg.pavilion ?? DEFAULT_PAVILION_CONFIG;
  const oldCap = oldPav.meridian_elixir_qi_cap ?? DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap;
  const newCap = newPav.meridian_elixir_qi_cap ?? DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap;
  if (newCap > oldCap) {
    immediateConfig.pavilion.meridian_elixir_qi_cap = oldCap;
    queueLeaf('pavilion.meridian_elixir_qi_cap', newCap, oldCap, 'raise_meridian_elixir_qi_cap');
  } else if (newCap < oldCap) {
    appliedImmediately.push('pavilion.meridian_elixir_qi_cap');
    cancelledPendingKeys.push('pavilion.meridian_elixir_qi_cap');
  }

  for (const item of PAVILION_CATALOG) {
    const oldItem = oldPav.items?.[item.id];
    const newItem = newPav.items?.[item.id];
    const oldCost = oldItem?.cost_stones ?? item.defaultCostStones;
    const newCost = newItem?.cost_stones ?? item.defaultCostStones;
    const key = `pavilion.items.${item.id}.cost_stones`;
    if (newCost < oldCost) {
      immediateConfig.pavilion.items[item.id] = {
        enabled: newItem?.enabled ?? oldItem?.enabled ?? true,
        cost_stones: oldCost,
      };
      queueLeaf(key, newCost, oldCost, `lower_pavilion_${item.id}_cost`);
    } else if (newCost > oldCost) {
      appliedImmediately.push(key);
      cancelledPendingKeys.push(key);
    }
  }

  // 10. Inner World Foundation gates, thresholds & re-refinement costs
  const oldIw = oldCfg.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;
  const newIw = proposedCfg.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;
  if (oldIw.foundation_gates_enabled && !newIw.foundation_gates_enabled) {
    immediateConfig.inner_world.foundation_gates_enabled = true;
    queueLeaf('inner_world.foundation_gates_enabled', false, true, 'disable_foundation_gates');
  } else if (!oldIw.foundation_gates_enabled && newIw.foundation_gates_enabled) {
    appliedImmediately.push('inner_world.foundation_gates_enabled');
    cancelledPendingKeys.push('inner_world.foundation_gates_enabled');
  }

  const guardNumericMin = (
    path: string,
    oldVal: number,
    newVal: number,
    revertFn: () => void,
    reason: string
  ) => {
    if (newVal < oldVal) {
      revertFn();
      queueLeaf(path, newVal, oldVal, reason);
    } else if (newVal > oldVal) {
      appliedImmediately.push(path);
      cancelledPendingKeys.push(path);
    }
  };

  guardNumericMin(
    'inner_world.refine_cost_per_delta_fledgling',
    oldIw.refine_cost_per_delta_fledgling,
    newIw.refine_cost_per_delta_fledgling,
    () => { immediateConfig.inner_world.refine_cost_per_delta_fledgling = oldIw.refine_cost_per_delta_fledgling; },
    'lower_refine_cost_fledgling'
  );
  guardNumericMin(
    'inner_world.refine_cost_per_delta_immortal',
    oldIw.refine_cost_per_delta_immortal,
    newIw.refine_cost_per_delta_immortal,
    () => { immediateConfig.inner_world.refine_cost_per_delta_immortal = oldIw.refine_cost_per_delta_immortal; },
    'lower_refine_cost_immortal'
  );

  const oldF = oldIw.foundation ?? DEFAULT_INNER_WORLD_CONFIG.foundation;
  const newF = newIw.foundation ?? DEFAULT_INNER_WORLD_CONFIG.foundation;
  const foundationKeys = [
    'fledgling_pb_minutes_for_max',
    'fledgling_two_hour_blocks_for_max',
    'fledgling_dao_heart_avg_for_max',
    'fledgling_landmark_levels_for_max',
    'fledgling_surplus_qi_bonus',
    'immortal_pb_minutes_for_max',
    'immortal_dao_heart_avg_for_max',
    'immortal_landmark_levels_for_max',
  ] as const;

  for (const fk of foundationKeys) {
    guardNumericMin(
      `inner_world.foundation.${fk}`,
      oldF[fk],
      newF[fk],
      () => { immediateConfig.inner_world.foundation[fk] = oldF[fk]; },
      `lower_inner_world_${fk}`
    );
  }

  return {
    immediateConfig,
    appliedImmediately,
    queuedCoolingOff,
    cancelledPendingKeys,
  };
}
