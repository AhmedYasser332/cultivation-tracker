import { DEFAULT_MOHASBA_ACTION_RULE, DEFAULT_SECT_CONFIG, DEFAULT_TOGGL_PROJECT_WEIGHT } from './defaults';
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

  return {
    immediateConfig,
    appliedImmediately,
    queuedCoolingOff,
    cancelledPendingKeys,
  };
}
