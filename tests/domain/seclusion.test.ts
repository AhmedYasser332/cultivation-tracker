import { describe, expect, it } from 'vitest';
import { cloneDefaultSettings } from '@/domain/defaults';
import {
  applyDaoHeartBonus,
  evaluateBracketIntegral,
  resolveOverlaps,
  scoreManualFocusSession,
  stitchAndScoreSeclusion,
  subtractIntervals,
} from '@/domain/seclusion';
import type { SettingsVersionRow } from '@/domain/types';

const v1: SettingsVersionRow = {
  id: 1,
  version_num: 1,
  effective_from: '-infinity',
  config_json: cloneDefaultSettings(),
  change_summary: 'v1',
  created_at: '2026-01-01T00:00:00Z',
};

const minMs = (m: number) => Date.parse('2026-12-15T10:00:00Z') + m * 60_000;

describe('seclusion domain math (FR-02 / US-02)', () => {
  it('matches US-02 exact super-linear rewards for 30m and stitched 30m + 5m gap + 30m = 60m', () => {
    const single = stitchAndScoreSeclusion(
      [{ entryId: 101, projectId: 1, description: 'Deep Work', startAtMs: minMs(0), stopAtMs: minMs(30), weight: 1.0 }],
      [v1]
    );
    expect(single).toHaveLength(1);
    expect(Math.round(single[0]!.baseQi)).toBe(32);
    expect(single[0]!.targetStones).toBe(15);

    const stitched = stitchAndScoreSeclusion(
      [
        { entryId: 101, projectId: 1, description: 'Deep Work', startAtMs: minMs(0), stopAtMs: minMs(30), weight: 1.0 },
        { entryId: 102, projectId: 1, description: 'Deep Work', startAtMs: minMs(35), stopAtMs: minMs(65), weight: 1.0 },
      ],
      [v1]
    );
    expect(stitched).toHaveLength(1);
    expect(stitched[0]!.blockKey).toBe('101');
    expect(stitched[0]!.activeSeconds).toBe(3600);
    expect(stitched[0]!.excludedGapSeconds).toBe(300);
    expect(Math.round(stitched[0]!.baseQi)).toBe(90);
    expect(stitched[0]!.targetStones).toBe(51);
  });

  it('splits blocks when gap exceeds 7-minute micro-break grace', () => {
    const blocks = stitchAndScoreSeclusion(
      [
        { entryId: 101, projectId: 1, description: 'A', startAtMs: minMs(0), stopAtMs: minMs(30), weight: 1.0 },
        { entryId: 102, projectId: 1, description: 'B', startAtMs: minMs(42), stopAtMs: minMs(72), weight: 1.0 },
      ],
      [v1]
    );
    expect(blocks).toHaveLength(2);
    expect(Math.round(blocks[0]!.baseQi) + Math.round(blocks[1]!.baseQi)).toBe(64);
    expect(blocks[0]!.targetStones + blocks[1]!.targetStones).toBe(30);
  });

  it('resolves overlaps deterministically (higher w_p wins; tie-breaks by earlier start then smaller entryId)', () => {
    // Inner lower-weight Admin (0.8) absorbed inside Deep Work (1.5) -> single continuous block under same_project
    const segs = resolveOverlaps([
      { entryId: 201, projectId: 1, description: 'Deep', startAtMs: minMs(0), stopAtMs: minMs(60), weight: 1.5 },
      { entryId: 202, projectId: 2, description: 'Admin', startAtMs: minMs(20), stopAtMs: minMs(40), weight: 0.8 },
    ]);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.entryId).toBe(201);
    expect(segs[0]!.stopAtMs - segs[0]!.startAtMs).toBe(60 * 60_000);

    // Inner higher-weight Deep Work (1.5) splits Admin (0.8) cleanly
    const splitSegs = resolveOverlaps([
      { entryId: 301, projectId: 2, description: 'Admin', startAtMs: minMs(0), stopAtMs: minMs(60), weight: 0.8 },
      { entryId: 302, projectId: 1, description: 'Deep', startAtMs: minMs(20), stopAtMs: minMs(40), weight: 1.5 },
    ]);
    expect(splitSegs.map((s) => s.entryId)).toEqual([301, 302, 301]);
  });

  it('applies per-segment stone_project_weight_cap (1.25) and >240m Anti-Burnout Taper', () => {
    // 4h Deep Work (w_p = 1.5, stone cap = 1.25) -> 1,161 Qi and 401 Stones per FR-02 economy check
    const res = scoreManualFocusSession(240, 1.5, v1.config_json, 0);
    expect(res.finalQi).toBe(1161);
    expect(res.rawStones).toBe(401);

    // Taper check: extra 60m past 240m adds 60 * 1.0 = 60 weighted Qi mins, 60 * 0.8 = 48 weighted Stone mins
    const at240Qi = evaluateBracketIntegral(240, v1.config_json.toggl.qi_brackets);
    const at300Qi = evaluateBracketIntegral(300, v1.config_json.toggl.qi_brackets);
    expect(at300Qi - at240Qi).toBeCloseTo(60, 6);

    // Dao Heart +16% on 100 base Qi -> 116 Qi (never negative)
    expect(applyDaoHeartBonus(100, 16)).toBe(116);
    expect(applyDaoHeartBonus(100, -10)).toBe(100);
  });

  it('subtracts overlapping frozen intervals cleanly for late quarantine resolution', () => {
    const rem = subtractIntervals(
      { startAtMs: minMs(0), endAtMs: minMs(120) },
      [
        { startAtMs: minMs(20), endAtMs: minMs(50) },
        { startAtMs: minMs(90), endAtMs: minMs(130) },
      ]
    );
    expect(rem).toEqual([
      { startAtMs: minMs(0), endAtMs: minMs(20) },
      { startAtMs: minMs(50), endAtMs: minMs(90) },
    ]);

    // Fully covered -> empty (0 credit)
    expect(
      subtractIntervals({ startAtMs: minMs(10), endAtMs: minMs(30) }, [{ startAtMs: minMs(0), endAtMs: minMs(60) }])
    ).toEqual([]);
  });

  it('disambiguates duplicate blockKeys when an inner higher-weight entry splits an outer entry & drops <500ms slivers', () => {
    const blocks = stitchAndScoreSeclusion(
      [
        { entryId: 100, projectId: 1, description: 'Outer', startAtMs: minMs(0), stopAtMs: minMs(120), weight: 1.0 },
        { entryId: 200, projectId: 2, description: 'Inner', startAtMs: minMs(30), stopAtMs: minMs(60), weight: 2.0 },
      ],
      [v1]
    );
    expect(blocks).toHaveLength(3);
    const keys = blocks.map((b) => b.blockKey);
    expect(new Set(keys).size).toBe(3); // Zero duplicate blockKey collisions!

    // Sub-second residual overlap (< 500ms) must not emit activeSeconds === 0 block
    const sliver = stitchAndScoreSeclusion(
      [
        { entryId: 500, projectId: 1, description: 'Tiny', startAtMs: minMs(0), stopAtMs: minMs(0) + 300, weight: 1.0 },
      ],
      [v1]
    );
    expect(sliver).toHaveLength(0);
  });
});
