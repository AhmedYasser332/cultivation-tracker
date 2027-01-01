import { describe, expect, it } from 'vitest';
import { cloneDefaultSettings } from '@/domain/defaults';
import { computeBundleOffers, matchesArabicQuery, normalizeArabicSearch } from '@/domain/i18n/ar';
import {
  filterLookbackCandidateBlocks,
  planMohasbaReconciliation,
  planTimestripeReconciliation,
} from '@/domain/reconciliation';
import { resolveKeyboardShortcut } from '@/domain/shortcuts';
import type { SettingsVersionRow } from '@/domain/types';
import { evaluateManualDatePolicy, SettingsConfigSchema } from '@/domain/validation';

const v1: SettingsVersionRow = {
  id: 1,
  version_num: 1,
  effective_from: '-infinity',
  config_json: cloneDefaultSettings(),
  change_summary: 'v1',
  created_at: '2026-01-01T00:00:00Z',
};

describe('reconciliation, validation, shortcuts & Arabic i18n', () => {
  it('applies constituent-overlap-safe Lookback Drop Rule', () => {
    const reconcileFromMs = Date.parse('2026-12-08T00:00:00Z');
    const kept = filterLookbackCandidateBlocks(
      [
        {
          blockKey: '1',
          settingsVersionId: 1,
          startAtMs: Date.parse('2026-12-07T20:00:00Z'),
          endAtMs: Date.parse('2026-12-07T21:00:00Z'),
          activeSeconds: 3600,
          excludedGapSeconds: 0,
          constituentEntryIds: [1],
          projectIds: [1],
          title: 'pure lookback',
          baseQi: 90,
          targetStones: 51,
          avgQiWeight: 1,
          avgStoneWeight: 1,
          heavyRuns: [],
        },
        {
          blockKey: '2',
          settingsVersionId: 1,
          startAtMs: Date.parse('2026-12-07T22:00:00Z'),
          endAtMs: Date.parse('2026-12-07T23:00:00Z'),
          activeSeconds: 3600,
          excludedGapSeconds: 0,
          constituentEntryIds: [2],
          projectIds: [1],
          title: 'previously persisted shrunk before boundary',
          baseQi: 90,
          targetStones: 51,
          avgQiWeight: 1,
          avgStoneWeight: 1,
          heavyRuns: [],
        },
      ],
      reconcileFromMs,
      [{ blockKey: '2', constituentEntryIds: [2, 3] }]
    );

    expect(kept.map((b) => b.blockKey)).toEqual(['2']);
  });

  it('baselines newly connected Timestripe spaces with 0 flood and restores pinned rewards on re-check', () => {
    const nowMs = Date.parse('2026-12-15T12:00:00Z');
    const first = planTimestripeReconciliation({
      nowMs,
      ianaTimezone: 'Africa/Cairo',
      activeVersion: v1,
      daoHeartBonusPct: 10,
      existingSpaceBaselines: {},
      selectedSpaceIds: ['space-1'],
      remoteGoals: [{ id: 'g-old', space_id: 'space-1', title: 'Old done', horizon: 'week', checked: true }],
      persistedGoals: [],
      confirmedAbsentReversals: new Set(),
    });
    expect(first.newSpaceBaselines['space-1']).toBeTruthy();
    expect(first.ops[0]!.status).toBe('baseline_ignored');
    expect(first.ops[0]!.qi_delta).toBe(0);

    // Re-checking a previously reversed goal restores exact pinned reward (0 farming drift)
    const recheck = planTimestripeReconciliation({
      nowMs,
      ianaTimezone: 'Africa/Cairo',
      activeVersion: v1,
      daoHeartBonusPct: 20, // Higher Dao Heart must NOT inflate pinned reward!
      existingSpaceBaselines: { 'space-1': '2026-12-01T00:00:00Z' },
      selectedSpaceIds: ['space-1'],
      remoteGoals: [{ id: 'g-1', space_id: 'space-1', title: 'Weekly', horizon: 'week', checked: true }],
      persistedGoals: [
        {
          goal_id: 'g-1',
          space_id: 'space-1',
          title: 'Weekly',
          horizon: 'week',
          status: 'reversed',
          first_credited_at: '2026-12-14T10:00:00Z',
          settings_version_id: 1,
          dao_heart_bonus_pct: 10,
          credited_qi: 132,
          credited_stones: 30,
          net_qi: 0,
          net_stones: 0,
        },
      ],
      confirmedAbsentReversals: new Set(),
    });
    expect(recheck.ops[0]!.qi_delta).toBe(132);
    expect(recheck.ops[0]!.stone_delta).toBe(30);
    expect(recheck.ops[0]!.first_credited_at).toBe('2026-12-14T10:00:00Z');

    // Duplicate remote goals with the same ID must emit only ONE canonical credit op (B-05)
    const dupes = planTimestripeReconciliation({
      nowMs,
      ianaTimezone: 'Africa/Cairo',
      activeVersion: v1,
      daoHeartBonusPct: 0,
      existingSpaceBaselines: { 'space-1': '2026-12-01T00:00:00Z' },
      selectedSpaceIds: ['space-1', 'space-1'],
      remoteGoals: [
        { id: 'g-dup', space_id: 'space-1', title: 'Duplicated Goal', horizon: 'day', checked: true },
        { id: 'g-dup', space_id: 'space-1', title: 'Duplicated Goal', horizon: 'day', checked: true },
      ],
      persistedGoals: [],
      confirmedAbsentReversals: new Set(),
    });
    expect(dupes.ops).toHaveLength(1);
    expect(dupes.ops[0]!.goal_id).toBe('g-dup');
  });

  it('reconciles Mohasba existing rows under their pinned settings_version_id and detects hard deletes', () => {
    const cfg1 = cloneDefaultSettings();
    cfg1.mohasba.action_rules['act-1'] = { mode: 'QI_AND_STONES', base_qi: 40, base_stones: 10, dao_heart_enabled: false };
    const cfg2 = cloneDefaultSettings();
    cfg2.mohasba.action_rules['act-1'] = { mode: 'OFF', base_qi: 0, base_stones: 0, dao_heart_enabled: false };

    const versions: SettingsVersionRow[] = [
      { ...v1, id: 1, version_num: 1, config_json: cfg1 },
      { ...v1, id: 2, version_num: 2, effective_from: '2026-12-14T00:00:00Z', config_json: cfg2 },
    ];

    // Existing credited row still DONE -> stays untouched under pinned v1 (0 delta, no retroactive clawback!)
    const keepOps = planMohasbaReconciliation({
      currentLogicalDate: '2026-12-15',
      baselineDate: '2026-12-10',
      dailyLogs: [{ action_id: 'act-1', log_date: '2026-12-13', status: 'DONE' }],
      actionNames: new Map([['act-1', 'أذكار']]),
      persistedStates: [
        { external_key: 'act-1:2026-12-13', action_id: 'act-1', log_date: '2026-12-13', settings_version_id: 1, status: 'credited', net_qi: 40, net_stones: 10 },
      ],
      settingsVersions: versions,
    });
    expect(keepOps).toHaveLength(0);

    // Hard-deleted row absent from dailyLogs -> exact reversal posted!
    const delOps = planMohasbaReconciliation({
      currentLogicalDate: '2026-12-15',
      baselineDate: '2026-12-10',
      dailyLogs: [],
      actionNames: new Map([['act-1', 'أذكار']]),
      persistedStates: [
        { external_key: 'act-1:2026-12-13', action_id: 'act-1', log_date: '2026-12-13', settings_version_id: 1, status: 'credited', net_qi: 40, net_stones: 10 },
      ],
      settingsVersions: versions,
    });
    expect(delOps).toHaveLength(1);
    expect(delOps[0]!.qi_delta).toBe(-40);
    expect(delOps[0]!.stone_delta).toBe(-10);
  });

  it('reconciles past-day QADAA_DONE (0.85x) up to 30 days back at updated_at without reversing old normal DONE', () => {
    const cfgOld = cloneDefaultSettings();
    cfgOld.mohasba.action_rules['act-q'] = { mode: 'OFF', base_qi: 0, base_stones: 0, dao_heart_enabled: false };
    const cfgNew = cloneDefaultSettings();
    cfgNew.mohasba.action_rules['act-q'] = { mode: 'QI_AND_STONES', base_qi: 100, base_stones: 20, dao_heart_enabled: true };

    const versions: SettingsVersionRow[] = [
      { ...v1, id: 1, version_num: 1, effective_from: '-infinity', config_json: cfgOld },
      { ...v1, id: 2, version_num: 2, effective_from: '2026-12-16T00:00:00Z', config_json: cfgNew },
    ];

    const ops = planMohasbaReconciliation({
      currentLogicalDate: '2026-12-22',
      baselineDate: '2026-12-16',
      ianaTimezone: 'Africa/Cairo',
      dailyLogs: [
        // 15 days old missed deed made up today (2026-12-22) as QADAA_DONE -> earns 0.85x under v2!
        {
          action_id: 'act-q',
          log_date: '2026-12-07',
          status: 'QADAA_DONE',
          updated_at: '2026-12-22T08:00:00Z',
        },
        // 15 days old normal DONE before baseline -> must NOT be credited
        {
          action_id: 'act-q',
          log_date: '2026-12-06',
          status: 'DONE',
          updated_at: '2026-12-06T20:00:00Z',
        },
      ],
      actionNames: new Map([['act-q', 'ورد القرآن']]),
      persistedStates: [
        // Older frozen normal DONE row (>7d ago) absent from dailyLogs -> must NOT be reversed
        {
          external_key: 'act-q:2026-12-10',
          action_id: 'act-q',
          log_date: '2026-12-10',
          settings_version_id: 2,
          status: 'credited',
          net_qi: 100,
          net_stones: 20,
        },
      ],
      settingsVersions: versions,
    });

    expect(ops).toHaveLength(1);
    expect(ops[0]!.external_key).toBe('act-q:2026-12-07');
    expect(ops[0]!.settings_version_id).toBe(2);
    expect(ops[0]!.qi_delta).toBe(85);
    expect(ops[0]!.stone_delta).toBe(17);
  });

  it('validates SettingsConfig, manual [yesterday, today] Stone policy, Arabic normalization & shortcuts', () => {
    expect(SettingsConfigSchema.safeParse(cloneDefaultSettings()).success).toBe(true);

    const nowMs = Date.parse('2026-12-15T12:00:00Z');
    expect(evaluateManualDatePolicy('2026-12-15', nowMs, 'Africa/Cairo')).toMatchObject({ valid: true, stoneEligible: true });
    expect(evaluateManualDatePolicy('2026-12-14', nowMs, 'Africa/Cairo')).toMatchObject({ valid: true, stoneEligible: true });
    expect(evaluateManualDatePolicy('2026-12-13', nowMs, 'Africa/Cairo')).toMatchObject({ valid: true, stoneEligible: false });
    expect(evaluateManualDatePolicy('2026-12-16', nowMs, 'Africa/Cairo')).toMatchObject({ valid: false, stoneEligible: false });
    // Invalid calendar date (Feb 31) rejected cleanly before Postgres ::DATE
    expect(evaluateManualDatePolicy('2026-02-31', nowMs, 'Africa/Cairo')).toMatchObject({ valid: false, stoneEligible: false });

    // Non-HTTPS mohasba.base_url rejected at schema layer
    const httpCfg = cloneDefaultSettings();
    httpCfg.mohasba.base_url = 'http://127.0.0.1:3000';
    expect(SettingsConfigSchema.safeParse(httpCfg).success).toBe(false);

    // Duplicate & padded Timestripe space_ids are canonicalized and deduplicated (B-05)
    const dupSpacesCfg = cloneDefaultSettings();
    dupSpacesCfg.timestripe.space_ids = [' sp-1 ', 'sp-1', 'sp-2'];
    const parsedSpaces = SettingsConfigSchema.safeParse(dupSpacesCfg);
    expect(parsedSpaces.success).toBe(true);
    if (parsedSpaces.success) {
      expect(parsedSpaces.data.timestripe.space_ids).toEqual(['sp-1', 'sp-2']);
    }

    expect(normalizeArabicSearch('أَحْجارُ الرُّوْحِيَّة إِعدادات')).toBe('احجار الروحيه اعدادات');
    expect(matchesArabicQuery('إعدادات بوابة الرواية', 'اعدادات بوابه الروايه')).toBe(true);

    const bundles = computeBundleOffers(cloneDefaultSettings().novel_gate);
    expect(bundles.map((b) => [b.id, b.cost_stones, b.credits])).toEqual([
      ['pack_1', 18, 1],
      ['pack_5', 80, 5],
      ['pack_10', 145, 10],
    ]);

    // Modifier guard: Ctrl+S must NEVER hijack browser Save!
    expect(
      resolveKeyboardShortcut({ code: 'KeyS', key: 's', ctrlKey: true, metaKey: false, altKey: false, defaultPrevented: false })
    ).toBeNull();
    expect(
      resolveKeyboardShortcut({ code: 'KeyS', key: 'س', ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false })
    ).toBe('action:sync');
    expect(
      resolveKeyboardShortcut({ code: 'Slash', key: '؟', ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false })
    ).toBe('open:help');
  });
});
