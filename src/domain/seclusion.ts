import { formatIsoDateInTimezone } from './dao-heart';
import { BASE_QI_PER_MIN, BASE_STONES_PER_MIN, DEFAULT_TOGGL_PROJECT_WEIGHT } from './defaults';
import type { SeclusionBracket, SettingsConfig, SettingsVersionRow } from './types';

export interface EligibleTogglEntry {
  entryId: number;
  projectId: number | null;
  description: string;
  startAtMs: number;
  stopAtMs: number;
  weight: number;
}

export interface ResolvedSegment {
  entryId: number;
  projectId: number | null;
  description: string;
  startAtMs: number;
  stopAtMs: number;
  weight: number;
}

export interface HeavyRun { start_at:string; end_at:string; min_weight:number }
export function heavyRuns(segments:readonly ResolvedSegment[]):HeavyRun[]{
 const runs:HeavyRun[]=[]
 for(const s of segments){
  if(s.projectId==null || !Number.isFinite(s.weight) || s.weight<2 || s.stopAtMs<=s.startAtMs) continue
  const start_at=new Date(s.startAtMs).toISOString(), end_at=new Date(s.stopAtMs).toISOString()
  const last=runs.at(-1)
  if(last?.end_at===start_at){
    last.end_at=end_at
    last.min_weight=Math.min(last.min_weight,s.weight)
  } else runs.push({start_at,end_at,min_weight:s.weight})
 }
 return runs
}

export interface ScoredSeclusionBlock {
  heavyRuns: HeavyRun[];
  blockKey: string;
  settingsVersionId: number;
  startAtMs: number;
  endAtMs: number;
  activeSeconds: number;
  excludedGapSeconds: number;
  constituentEntryIds: number[];
  projectIds: Array<number | null>;
  title: string;
  baseQi: number;
  targetStones: number;
  avgQiWeight: number;
  avgStoneWeight: number;
}

export interface TimeInterval {
  startAtMs: number;
  endAtMs: number;
}

/**
 * Contiguous half-open [start_min, end_min) marginal bracket integral.
 * Returns sum(max(0, min(D, end) - start) * mult) in weighted-minute units.
 */
export function evaluateBracketIntegral(
  durationMinutes: number,
  brackets: readonly SeclusionBracket[]
): number {
  if (durationMinutes <= 0 || brackets.length === 0) return 0;

  let total = 0;
  for (const b of brackets) {
    const upper = b.end_min === null ? durationMinutes : Math.min(durationMinutes, b.end_min);
    const minsInBracket = Math.max(0, upper - b.start_min);
    if (minsInBracket > 0) {
      total += minsInBracket * b.mult;
    }
  }
  return total;
}

export function applyDaoHeartBonus(baseQi: number, daoHeartBonusPct: number): number {
  const safeBonus = Math.max(0, daoHeartBonusPct);
  return Math.round(baseQi * (1 + safeBonus / 100));
}

export function getProjectWeight(
  projectId: number | null,
  projectWeights: Readonly<Record<string, number>>
): number {
  if (projectId === null) return DEFAULT_TOGGL_PROJECT_WEIGHT;
  const key = String(projectId);
  const w = projectWeights[key];
  return typeof w === 'number' ? w : DEFAULT_TOGGL_PROJECT_WEIGHT;
}

export function resolveSettingsVersionAt(
  timestampMs: number,
  versions: readonly SettingsVersionRow[]
): SettingsVersionRow {
  if (versions.length === 0) {
    throw new Error('No settings_versions available for point-in-time lookup.');
  }

  // Versions sorted descending by effective_from (fallback to version_num = 1)
  const sorted = versions.slice().sort((a, b) => {
    const aMs = a.effective_from === '-infinity' ? Number.NEGATIVE_INFINITY : Date.parse(a.effective_from);
    const bMs = b.effective_from === '-infinity' ? Number.NEGATIVE_INFINITY : Date.parse(b.effective_from);
    if (bMs !== aMs) return bMs - aMs;
    return b.version_num - a.version_num;
  });

  for (const v of sorted) {
    const effMs = v.effective_from === '-infinity' ? Number.NEGATIVE_INFINITY : Date.parse(v.effective_from);
    if (effMs <= timestampMs) {
      return v;
    }
  }

  return sorted[sorted.length - 1]!;
}

/**
 * Step 1: Deterministic overlap resolution into a clean non-overlapping timeline.
 * Higher weight w_p wins; tie-break: earlier startAtMs, then smaller entryId.
 */
export function resolveOverlaps(entries: readonly EligibleTogglEntry[]): ResolvedSegment[] {
  const valid = entries.filter((e) => e.stopAtMs > e.startAtMs && e.weight > 0);
  if (valid.length === 0) return [];

  const pointsSet = new Set<number>();
  for (const e of valid) {
    pointsSet.add(e.startAtMs);
    pointsSet.add(e.stopAtMs);
  }
  const points = Array.from(pointsSet).sort((a, b) => a - b);

  const rawSegments: ResolvedSegment[] = [];

  for (let i = 0; i < points.length - 1; i += 1) {
    const segStart = points[i]!;
    const segEnd = points[i + 1]!;
    if (segEnd - segStart < 500) continue;

    let winner: EligibleTogglEntry | null = null;
    for (const e of valid) {
      if (e.startAtMs <= segStart && e.stopAtMs >= segEnd) {
        if (
          winner === null ||
          e.weight > winner.weight ||
          (e.weight === winner.weight && e.startAtMs < winner.startAtMs) ||
          (e.weight === winner.weight && e.startAtMs === winner.startAtMs && e.entryId < winner.entryId)
        ) {
          winner = e;
        }
      }
    }

    if (winner !== null) {
      const prev = rawSegments[rawSegments.length - 1];
      if (prev && prev.entryId === winner.entryId && prev.stopAtMs === segStart) {
        prev.stopAtMs = segEnd;
      } else {
        rawSegments.push({
          entryId: winner.entryId,
          projectId: winner.projectId,
          description: winner.description,
          startAtMs: segStart,
          stopAtMs: segEnd,
          weight: winner.weight,
        });
      }
    }
  }

  return rawSegments;
}

/**
 * Subtracts excluded intervals (e.g., existing frozen seclusion_blocks) from a single target interval.
 * Used for Late Quarantine Resolution so overlapping retroactive entries never double-credit.
 */
export function subtractIntervals(
  target: TimeInterval,
  exclusions: readonly TimeInterval[]
): TimeInterval[] {
  if (target.endAtMs <= target.startAtMs) return [];

  const relevant = exclusions
    .filter((ex) => ex.endAtMs > target.startAtMs && ex.startAtMs < target.endAtMs)
    .map((ex) => ({
      startAtMs: Math.max(target.startAtMs, ex.startAtMs),
      endAtMs: Math.min(target.endAtMs, ex.endAtMs),
    }))
    .sort((a, b) => a.startAtMs - b.startAtMs);

  if (relevant.length === 0) return [target];

  const remaining: TimeInterval[] = [];
  let cursor = target.startAtMs;

  for (const ex of relevant) {
    if (ex.startAtMs > cursor) {
      remaining.push({ startAtMs: cursor, endAtMs: ex.startAtMs });
    }
    if (ex.endAtMs > cursor) {
      cursor = ex.endAtMs;
    }
  }

  if (cursor < target.endAtMs) {
    remaining.push({ startAtMs: cursor, endAtMs: target.endAtMs });
  }

  return remaining;
}

/**
 * Step 2: Micro-break stitching & piecewise marginal scoring under effective-dated SettingsVersions.
 * Optional `extendedGraceDates` honors Extended Sandglass (15m grace) persistently across the 7-day mutable window.
 */
export function stitchAndScoreSeclusion(
  entries: readonly EligibleTogglEntry[],
  versions: readonly SettingsVersionRow[],
  options?: {
    graceByDate?: ReadonlyMap<string,number>;
    extendedGraceDates?: ReadonlySet<string>;
    ianaTimezone?: string;
  }
): ScoredSeclusionBlock[] {
  const segments = resolveOverlaps(entries).sort((a, b) =>
    a.startAtMs !== b.startAtMs ? a.startAtMs - b.startAtMs : a.entryId - b.entryId
  );

  if (segments.length === 0) return [];

  const blocks: ScoredSeclusionBlock[] = [];
  let currentSegments: ResolvedSegment[] = [segments[0]!];
  let currentVersion = resolveSettingsVersionAt(segments[0]!.startAtMs, versions);

  const finalizeBlock = (segs: ResolvedSegment[], ver: SettingsVersionRow): ScoredSeclusionBlock | null => {
    let activeSeconds = 0;
    let excludedGapSeconds = 0;
    let qiWeightedSeconds = 0;
    let stoneWeightedSeconds = 0;

    const stoneCap = ver.config_json.toggl.stone_project_weight_cap;
    const entryIdSet = new Set<number>();
    const projectIds: Array<number | null> = [];
    const seenProjects = new Set<number | null>();

    for (let i = 0; i < segs.length; i += 1) {
      const seg = segs[i]!;
      const sec = Math.max(0, Math.round((seg.stopAtMs - seg.startAtMs) / 1000));
      if (sec <= 0) continue;
      activeSeconds += sec;
      qiWeightedSeconds += sec * seg.weight;
      stoneWeightedSeconds += sec * Math.min(seg.weight, stoneCap);
      entryIdSet.add(seg.entryId);

      if (!seenProjects.has(seg.projectId)) {
        seenProjects.add(seg.projectId);
        projectIds.push(seg.projectId);
      }

      if (i > 0) {
        const prev = segs[i - 1]!;
        const gapSec = Math.max(0, Math.round((seg.startAtMs - prev.stopAtMs) / 1000));
        excludedGapSeconds += gapSec;
      }
    }

    if (activeSeconds <= 0 || entryIdSet.size === 0) {
      return null;
    }

    const constituentEntryIds = Array.from(entryIdSet).sort((a, b) => a - b);
    const blockKey = String(constituentEntryIds[0]!);
    const durationMinutes = activeSeconds / 60;
    const avgQiWeight = activeSeconds > 0 ? qiWeightedSeconds / activeSeconds : 1;
    const avgStoneWeight = activeSeconds > 0 ? stoneWeightedSeconds / activeSeconds : 1;

    const qiIntegral = evaluateBracketIntegral(durationMinutes, ver.config_json.toggl.qi_brackets);
    const stoneIntegral = evaluateBracketIntegral(durationMinutes, ver.config_json.toggl.stone_brackets);

    const baseQi = avgQiWeight * BASE_QI_PER_MIN * qiIntegral;
    const targetStones = Math.round(avgStoneWeight * BASE_STONES_PER_MIN * stoneIntegral);

    const firstTitle = segs.find((s) => s.description.trim().length > 0)?.description.trim() ?? 'خلوة تركيز';

    return {
      blockKey,
      heavyRuns: heavyRuns(segs),
      settingsVersionId: ver.id,
      startAtMs: segs[0]!.startAtMs,
      endAtMs: segs[segs.length - 1]!.stopAtMs,
      activeSeconds,
      excludedGapSeconds,
      constituentEntryIds,
      projectIds,
      title: firstTitle,
      baseQi,
      targetStones,
      avgQiWeight,
      avgStoneWeight,
    };
  };

  for (let i = 1; i < segments.length; i += 1) {
    const prev = currentSegments[currentSegments.length - 1]!;
    const next = segments[i]!;
    let graceMin = currentVersion.config_json.toggl.micro_break_grace_minutes;
    if (options?.graceByDate || options?.extendedGraceDates) {
      const tz = options.ianaTimezone || currentVersion.config_json.account.iana_timezone || 'Africa/Cairo';
      const prevDate = formatIsoDateInTimezone(prev.stopAtMs, tz);
      const nextDate = formatIsoDateInTimezone(next.startAtMs, tz);
      graceMin = Math.max(graceMin, options.graceByDate?.get(prevDate) ?? 0, options.graceByDate?.get(nextDate) ?? 0);
      if (options.extendedGraceDates?.has(prevDate) || options.extendedGraceDates?.has(nextDate)) {
        graceMin = Math.max(graceMin, 15);
      }
    }
    const graceMs = graceMin * 60_000;
    const contextRule = currentVersion.config_json.toggl.context_rule;

    const gapMs = next.startAtMs - prev.stopAtMs;
    const projectCompatible =
      contextRule === 'any_eligible_project' || prev.projectId === next.projectId;

    if (gapMs <= graceMs && projectCompatible) {
      currentSegments.push(next);
    } else {
      const finalized = finalizeBlock(currentSegments, currentVersion);
      if (finalized) blocks.push(finalized);
      currentSegments = [next];
      currentVersion = resolveSettingsVersionAt(next.startAtMs, versions);
    }
  }

  const lastFinalized = finalizeBlock(currentSegments, currentVersion);
  if (lastFinalized) blocks.push(lastFinalized);

  // Disambiguate split-overlap fragments sharing the same min(entryId) so blockKey is guaranteed 1:1 unique
  const keyCounts = new Map<string, number>();
  for (const blk of blocks) {
    keyCounts.set(blk.blockKey, (keyCounts.get(blk.blockKey) ?? 0) + 1);
  }
  for (const blk of blocks) {
    if ((keyCounts.get(blk.blockKey) ?? 0) > 1) {
      blk.blockKey = `${blk.blockKey}:${Math.floor(blk.startAtMs / 1000)}`;
    }
  }

  return blocks;
}

export function scoreManualFocusSession(
  durationMinutes: number,
  projectWeight: number,
  config: SettingsConfig,
  daoHeartBonusPct: number
): { baseQi: number; finalQi: number; rawStones: number } {
  if (durationMinutes <= 0 || projectWeight <= 0) {
    return { baseQi: 0, finalQi: 0, rawStones: 0 };
  }

  const stoneWeight = Math.min(projectWeight, config.toggl.stone_project_weight_cap);
  const baseQi =
    projectWeight * BASE_QI_PER_MIN * evaluateBracketIntegral(durationMinutes, config.toggl.qi_brackets);
  const finalQi = applyDaoHeartBonus(baseQi, daoHeartBonusPct);
  const rawStones = Math.round(
    stoneWeight * BASE_STONES_PER_MIN * evaluateBracketIntegral(durationMinutes, config.toggl.stone_brackets)
  );

  return { baseQi, finalQi, rawStones };
}
