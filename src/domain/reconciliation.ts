import { addDaysIso, formatIsoDateInTimezone, scoreMohasbaCell } from './dao-heart';
import type { MohasbaDailyLogLike } from './dao-heart';
import { applyDaoHeartBonus, resolveSettingsVersionAt } from './seclusion';
import type { ScoredSeclusionBlock } from './seclusion';
import type { SettingsVersionRow, TimestripeHorizon } from './types';

export interface ExistingMutableBlockRef {
  blockKey: string;
  constituentEntryIds: readonly number[];
}

export interface TimestripeRemoteGoal {
  id: string;
  space_id: string;
  title: string;
  horizon: TimestripeHorizon;
  checked: boolean;
}

export interface TimestripePersistedGoal {
  goal_id: string;
  space_id: string;
  title: string;
  horizon: string | null;
  status: 'baseline_ignored' | 'credited' | 'reversed';
  first_credited_at: string | null;
  settings_version_id: number | null;
  dao_heart_bonus_pct: number;
  credited_qi: number;
  credited_stones: number;
  net_qi: number;
  net_stones: number;
}

export interface TimestripeGoalOp {
  goal_id: string;
  space_id: string;
  title: string;
  horizon: TimestripeHorizon;
  status: 'baseline_ignored' | 'credited' | 'reversed';
  first_credited_at: string | null;
  settings_version_id: number | null;
  dao_heart_bonus_pct: number;
  credited_qi: number;
  credited_stones: number;
  net_qi: number;
  net_stones: number;
  qi_delta: number;
  stone_delta: number;
  ledger_kind: 'earn' | 'reconcile_delta' | 'reconcile_reversal';
  effective_date: string;
}

export interface MohasbaPersistedState {
  was_qadaa?: boolean;
  completed_at?: string | null;
  external_key: string;
  action_id: string;
  log_date: string;
  settings_version_id: number;
  status: 'credited' | 'reversed';
  net_qi: number;
  net_stones: number;
  updated_at?: string | null;
}

export interface MohasbaSyncOp {
  was_qadaa: boolean;
  completed_at: string | null;
  external_key: string;
  action_id: string;
  log_date: string;
  settings_version_id: number;
  status: 'credited' | 'reversed';
  net_qi: number;
  net_stones: number;
  qi_delta: number;
  stone_delta: number;
  ledger_kind: 'earn' | 'reconcile_delta' | 'reconcile_reversal';
  title: string;
}

/**
 * Lookback Drop Rule (Constituent-Overlap Safe):
 * Drop a candidate block whose endAtMs < reconcileFromMs ONLY IF it shares zero
 * constituent_entry_ids with any previously persisted active non-frozen block.
 */
export function filterLookbackCandidateBlocks(
  candidates: readonly ScoredSeclusionBlock[],
  reconcileFromMs: number,
  existingMutableBlocks: readonly ExistingMutableBlockRef[]
): ScoredSeclusionBlock[] {
  const existingEntryIds = new Set<number>();
  for (const blk of existingMutableBlocks) {
    for (const id of blk.constituentEntryIds) {
      existingEntryIds.add(id);
    }
  }

  return candidates.filter((cand) => {
    if (cand.endAtMs >= reconcileFromMs) return true;
    return cand.constituentEntryIds.some((id) => existingEntryIds.has(id));
  });
}

/**
 * Parses optional duration suffix from a Timestripe goal title when `parse_timestripe_durations` is ON.
 * Supports e.g. "20 mins", "45 min", "1.5 hours", "2 hrs", "30 دقيقة", "1.5 ساعة".
 */
export function parseTimestripeDurationMinutes(title: string): number | null {
  const hrMatch = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h\b|ساعة|ساعات)/iu.exec(title);
  if (hrMatch) {
    const hrs = Number(hrMatch[1]);
    if (Number.isFinite(hrs) && hrs > 0 && hrs <= 12) return Math.round(hrs * 60);
  }
  const minMatch = /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m\b|دقيقة|دقائق)/iu.exec(title);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (Number.isFinite(mins) && mins > 0 && mins <= 720) return Math.round(mins);
  }
  return null;
}

export function normalizeTimestripeHorizon(raw: string | null | undefined): TimestripeHorizon {
  switch (raw?.toLowerCase()) {
    case 'day':
      return 'day';
    case 'week':
      return 'week';
    case 'month':
      return 'month';
    case 'quarter':
      return 'quarter';
    case 'year':
      return 'year';
    default:
      return 'none';
  }
}

export function planTimestripeReconciliation(params: {
  nowMs: number;
  ianaTimezone: string;
  activeVersion: SettingsVersionRow;
  daoHeartBonusPct: number;
  existingSpaceBaselines: Readonly<Record<string, string>>;
  selectedSpaceIds: readonly string[];
  remoteGoals: readonly TimestripeRemoteGoal[];
  persistedGoals: readonly TimestripePersistedGoal[];
  confirmedAbsentReversals: ReadonlySet<string>;
  importInitialChecked?: boolean;
}): { newSpaceBaselines: Record<string, string>; ops: TimestripeGoalOp[] } {
  const nowIso = new Date(params.nowMs).toISOString();
  const todayIso = formatIsoDateInTimezone(params.nowMs, params.ianaTimezone);
  const sevenDaysAgoMs = params.nowMs - 7 * 86_400_000;

  const newSpaceBaselines: Record<string, string> = {};
  const newlyBaselinedSpaces = new Set<string>();
  for (const spaceId of params.selectedSpaceIds) {
    if (!params.existingSpaceBaselines[spaceId]) {
      newSpaceBaselines[spaceId] = nowIso;
      newlyBaselinedSpaces.add(spaceId);
    }
  }

  const persistedMap = new Map<string, TimestripePersistedGoal>();
  for (const p of params.persistedGoals) {
    persistedMap.set(p.goal_id, p);
  }

  const remoteMap = new Map<string, TimestripeRemoteGoal>();
  for (const g of params.remoteGoals) {
    const existing = remoteMap.get(g.id);
    if (!existing || (!existing.checked && g.checked)) {
      remoteMap.set(g.id, g);
    }
  }

  const ops: TimestripeGoalOp[] = [];
  const cfg = params.activeVersion.config_json.timestripe;

  for (const goal of remoteMap.values()) {
    const prev = persistedMap.get(goal.id);

    if (goal.checked) {
      if (!prev) {
        if (newlyBaselinedSpaces.has(goal.space_id) && !params.importInitialChecked) {
          ops.push({
            goal_id: goal.id,
            space_id: goal.space_id,
            title: goal.title,
            horizon: goal.horizon,
            status: 'baseline_ignored',
            first_credited_at: null,
            settings_version_id: params.activeVersion.id,
            dao_heart_bonus_pct: 0,
            credited_qi: 0,
            credited_stones: 0,
            net_qi: 0,
            net_stones: 0,
            qi_delta: 0,
            stone_delta: 0,
            ledger_kind: 'earn',
            effective_date: todayIso,
          });
          continue;
        }

        const bonus = cfg.horizon_bonuses[goal.horizon];
        let baseQi = bonus.qi;
        let stones = bonus.stones;
        if (cfg.parse_timestripe_durations) {
          const mins = parseTimestripeDurationMinutes(goal.title);
          if (mins !== null) {
            baseQi += mins * cfg.fallback_qi_per_min;
            stones += Math.round(mins * cfg.fallback_stones_per_min);
          }
        }
        const finalQi = applyDaoHeartBonus(baseQi, params.daoHeartBonusPct);

        ops.push({
          goal_id: goal.id,
          space_id: goal.space_id,
          title: goal.title,
          horizon: goal.horizon,
          status: 'credited',
          first_credited_at: nowIso,
          settings_version_id: params.activeVersion.id,
          dao_heart_bonus_pct: params.daoHeartBonusPct,
          credited_qi: finalQi,
          credited_stones: stones,
          net_qi: finalQi,
          net_stones: stones,
          qi_delta: finalQi,
          stone_delta: stones,
          ledger_kind: 'earn',
          effective_date: todayIso,
        });
      } else if (prev.status === 'reversed') {
        // Restore exact original pinned reward without resetting first_credited_at
        const dQi = prev.credited_qi - prev.net_qi;
        const dStones = prev.credited_stones - prev.net_stones;
        ops.push({
          goal_id: goal.id,
          space_id: goal.space_id,
          title: goal.title,
          horizon: goal.horizon,
          status: 'credited',
          first_credited_at: prev.first_credited_at,
          settings_version_id: prev.settings_version_id,
          dao_heart_bonus_pct: prev.dao_heart_bonus_pct,
          credited_qi: prev.credited_qi,
          credited_stones: prev.credited_stones,
          net_qi: prev.credited_qi,
          net_stones: prev.credited_stones,
          qi_delta: dQi,
          stone_delta: dStones,
          ledger_kind: 'reconcile_delta',
          effective_date: todayIso,
        });
      }
    } else if (prev && prev.status === 'credited' && prev.first_credited_at) {
      const firstMs = Date.parse(prev.first_credited_at);
      if (firstMs >= sevenDaysAgoMs) {
        ops.push({
          goal_id: goal.id,
          space_id: goal.space_id,
          title: goal.title,
          horizon: goal.horizon,
          status: 'reversed',
          first_credited_at: prev.first_credited_at,
          settings_version_id: prev.settings_version_id,
          dao_heart_bonus_pct: prev.dao_heart_bonus_pct,
          credited_qi: prev.credited_qi,
          credited_stones: prev.credited_stones,
          net_qi: 0,
          net_stones: 0,
          qi_delta: -prev.net_qi,
          stone_delta: -prev.net_stones,
          ledger_kind: 'reconcile_reversal',
          effective_date: todayIso,
        });
      }
    }
  }

  // Reversals for goals absent from paginated list ONLY when explicitly confirmed 404 or unchecked
  for (const prev of params.persistedGoals) {
    if (prev.status !== 'credited' || !prev.first_credited_at) continue;
    if (remoteMap.has(prev.goal_id)) continue;
    if (!params.confirmedAbsentReversals.has(prev.goal_id)) continue;
    if (Date.parse(prev.first_credited_at) < sevenDaysAgoMs) continue;

    ops.push({
      goal_id: prev.goal_id,
      space_id: prev.space_id,
      title: prev.title,
      horizon: normalizeTimestripeHorizon(prev.horizon),
      status: 'reversed',
      first_credited_at: prev.first_credited_at,
      settings_version_id: prev.settings_version_id,
      dao_heart_bonus_pct: prev.dao_heart_bonus_pct,
      credited_qi: prev.credited_qi,
      credited_stones: prev.credited_stones,
      net_qi: 0,
      net_stones: 0,
      qi_delta: -prev.net_qi,
      stone_delta: -prev.net_stones,
      ledger_kind: 'reconcile_reversal',
      effective_date: todayIso,
    });
  }

  return { newSpaceBaselines, ops };
}

function computeEndOfLocalDayMs(isoDate: string, ianaTimezone: string): number {
  const nextIso = addDaysIso(isoDate, 1);
  const approxMidnight = Date.parse(`${nextIso}T00:00:00Z`);
  let lo = approxMidnight - 18 * 3_600_000;
  let hi = approxMidnight + 18 * 3_600_000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    const localDate = formatIsoDateInTimezone(mid, ianaTimezone);
    if (localDate < nextIso) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi - 1000;
}

export function planMohasbaReconciliation(params: {
  currentLogicalDate: string;
  baselineDate: string | null;
  ianaTimezone?: string;
  dailyLogs: readonly MohasbaDailyLogLike[];
  actionNames: ReadonlyMap<string, string>;
  persistedStates: readonly MohasbaPersistedState[];
  settingsVersions: readonly SettingsVersionRow[];
}): MohasbaSyncOp[] {
  const tz = params.ianaTimezone || 'Africa/Cairo';
  const windowStart = addDaysIso(params.currentLogicalDate, -7);
  const effectiveFrom =
    params.baselineDate && params.baselineDate > windowStart ? params.baselineDate : windowStart;
  const qadaaWindowStart = addDaysIso(params.currentLogicalDate, -30);
  const qadaaUpdatedFloor = params.baselineDate ?? qadaaWindowStart;

  const versionById = new Map<number, SettingsVersionRow>();
  for (const v of params.settingsVersions) {
    versionById.set(v.id, v);
  }

  const allPersistedByKey = new Map<string, MohasbaPersistedState>();
  const persistedMap = new Map<string, MohasbaPersistedState>();
  for (const s of params.persistedStates) {
    allPersistedByKey.set(s.external_key, s);
    if (s.log_date >= effectiveFrom) {
      persistedMap.set(s.external_key, s);
      continue;
    }
    // Past-day QADAA_DONE credited within the mutable 7-day window remains reversible if undone
    if (s.log_date >= qadaaWindowStart && s.status === 'credited' && s.updated_at) {
      const credMs = Date.parse(s.updated_at);
      if (Number.isFinite(credMs) && formatIsoDateInTimezone(credMs, tz) >= windowStart) {
        persistedMap.set(s.external_key, s);
      }
    }
  }

  const remoteMap = new Map<string, MohasbaDailyLogLike>();
  for (const log of params.dailyLogs) {
    if (log.log_date > params.currentLogicalDate) continue;
    const key = `${log.action_id}:${log.log_date}`;

    if (log.log_date >= effectiveFrom) {
      remoteMap.set(key, log);
      continue;
    }

    // Past-day QADAA_DONE (0.85x) lookback up to 30 days when actually completed on/after baselineDate
    if (log.status === 'QADAA_DONE' && log.log_date >= qadaaWindowStart && log.updated_at) {
      const updatedMs = Date.parse(log.updated_at);
      if (Number.isFinite(updatedMs)) {
        const updatedLocalDate = formatIsoDateInTimezone(updatedMs, tz);
        if (updatedLocalDate >= qadaaUpdatedFloor) {
          remoteMap.set(key, log);
          const existingOlder = allPersistedByKey.get(key);
          if (existingOlder) {
            persistedMap.set(key, existingOlder);
          }
        }
      }
    }
  }

  const allKeys = new Set<string>([...persistedMap.keys(), ...remoteMap.keys()]);
  const ops: MohasbaSyncOp[] = [];

  for (const key of allKeys) {
    const prev = persistedMap.get(key);
    const log = remoteMap.get(key);

    const actionId = prev?.action_id ?? log!.action_id;
    const logDate = prev?.log_date ?? log!.log_date;
    const actionTitle = params.actionNames.get(actionId) ?? actionId;

    // Pinned version for existing rows; for newly discovered QADAA_DONE resolve at updated_at (when made up),
    // otherwise resolve at min(updated_at, endOfDayMs).
    let version: SettingsVersionRow;
    if (prev && versionById.has(prev.settings_version_id)) {
      version = versionById.get(prev.settings_version_id)!;
    } else {
      const endOfDayMs = computeEndOfLocalDayMs(logDate, tz);
      const updatedMs = log?.updated_at ? Date.parse(log.updated_at) : Number.NaN;
      let refMs = endOfDayMs;
      if (Number.isFinite(updatedMs)) {
        refMs = log?.status === 'QADAA_DONE' ? updatedMs : Math.min(updatedMs, endOfDayMs);
      }
      version = resolveSettingsVersionAt(Number.isFinite(refMs) ? refMs : endOfDayMs, params.settingsVersions);
    }

    const rule = version.config_json.mohasba.action_rules[actionId];
    const score = scoreMohasbaCell(log);

    let targetQi = 0;
    let targetStones = 0;
    if (rule && score !== null && score > 0) {
      if (rule.mode === 'QI_ONLY') {
        targetQi = Math.round(rule.base_qi * score);
      } else if (rule.mode === 'QI_AND_STONES') {
        targetQi = Math.round(rule.base_qi * score);
        targetStones = Math.round(rule.base_stones * score);
      }
    }

    const prevQi = prev ? prev.net_qi : 0;
    const prevStones = prev ? prev.net_stones : 0;
    const dQi = targetQi - prevQi;
    const dStones = targetStones - prevStones;

    if (!prev && targetQi === 0 && targetStones === 0) {
      continue;
    }

    const was_qadaa = log?.status === 'QADAA_DONE';
    const completed_at = was_qadaa && log.updated_at && Number.isFinite(Date.parse(log.updated_at))
      ? new Date(log.updated_at).toISOString() : null;
    const previousTime = prev?.completed_at ? Date.parse(prev.completed_at) : null;
    if (!dQi && !dStones && was_qadaa === !!prev?.was_qadaa &&
        previousTime === (completed_at ? Date.parse(completed_at) : null)) continue;

    const isReversal = targetQi === 0 && targetStones === 0;
    ops.push({
      external_key: key,
      was_qadaa, completed_at,
      action_id: actionId,
      log_date: logDate,
      settings_version_id: version.id,
      status: isReversal ? 'reversed' : 'credited',
      net_qi: targetQi,
      net_stones: targetStones,
      qi_delta: dQi,
      stone_delta: dStones,
      ledger_kind: !prev ? 'earn' : isReversal ? 'reconcile_reversal' : 'reconcile_delta',
      title: `المحاسبة: ${actionTitle}`,
    });
  }

  return ops;
}
