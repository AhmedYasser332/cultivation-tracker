import { describe, expect, it } from 'vitest';
import { DEFAULT_SECT_CONFIG } from '@/domain/defaults';
import { evaluateSectMissions, getIsoWeekBounds, resolveSectRank } from '@/domain/sect';

describe('Sect ranks and missions', () => {
  it('resolves all 6 Sect ranks cumulatively', () => {
    expect(resolveSectRank(0).current.rank).toBe(1);
    expect(resolveSectRank(249).current.rank).toBe(1);
    expect(resolveSectRank(250).current.rank).toBe(2);
    expect(resolveSectRank(750).current.rank).toBe(3);
    expect(resolveSectRank(2400).current.rank).toBe(4);
    expect(resolveSectRank(5500).current.rank).toBe(5);
    const apex = resolveSectRank(10000);
    expect(apex.current.rank).toBe(6);
    expect(apex.next).toBeNull();
    expect(apex.progressPct).toBe(100);
  });

  it('computes ISO week bounds Monday through Sunday', () => {
    const b = getIsoWeekBounds('2026-12-22'); // Tuesday
    expect(b.weekStartIso).toBe('2026-12-21');
    expect(b.weekEndIso).toBe('2026-12-27');
    expect(b.weekKey).toBe('2026-W52');
  });

  it('evaluates daily, weekly, and optional bounty scroll missions deterministically', () => {
    const missions = evaluateSectMissions({
      todayIso: '2026-12-22',
      sectConfig: DEFAULT_SECT_CONFIG,
      blocks: [
        { effective_date: '2026-12-21', active_seconds: 7200, constituent_entry_ids: [1] },
        { effective_date: '2026-12-22', active_seconds: 5400, constituent_entry_ids: [2] },
        { effective_date: '2026-12-22', active_seconds: 3600, constituent_entry_ids: [3] },
      ],
      todayHeavyProjectSeconds: 3000,
      hasPriorityProjectsConfigured: true,
      effectiveDaoHeartScore: 74,
      verifiedPbSeconds: 5400, // scales daily_deep_block target to 90m
      claimedKeys: new Set(['daily:2026-12-22:daily_heavy_project']),
      bountyScrollActiveToday: true,
    });

    expect(missions).toHaveLength(6);
    const deep = missions.find((m) => m.id === 'daily_deep_block')!;
    expect(deep.targetValue).toBe(90);
    expect(deep.completed).toBe(true);
    expect(deep.claimed).toBe(false);

    const heavy = missions.find((m) => m.id === 'daily_heavy_project')!;
    expect(heavy.completed).toBe(true);
    expect(heavy.claimed).toBe(true);

    const harmony = missions.find((m) => m.id === 'daily_dao_harmony')!;
    expect(harmony.completed).toBe(true);

    const bounty = missions.find((m) => m.id === 'daily_bounty_sprint')!;
    expect(bounty.isBonusScroll).toBe(true);
    expect(bounty.completed).toBe(true);
    expect(bounty.rewards.stones).toBe(0);

    const weeklyTriple = missions.find((m) => m.id === 'weekly_triple_deep')!;
    expect(weeklyTriple.completed).toBe(true);
    expect(weeklyTriple.rewards.stones).toBe(10);
  });
});
