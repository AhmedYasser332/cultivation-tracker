import { describe, expect, it } from 'vitest';
import {
  buildMohasbaActionNameMap,
  computeDaoHeart,
  computeDaoHeartBonusPct,
  resolveMohasbaActionTitle,
  resolveMohasbaLogicalDate,
} from '@/domain/dao-heart';
import type { MohasbaActionRule } from '@/domain/types';

describe('dao-heart & adhan Fajr rollover (FR-04 / US-05)', () => {
  const cairoSettings = {
    rollover_mode: 'FAJR' as const,
    iana_timezone: 'Africa/Cairo',
    latitude: 30.0444,
    longitude: 31.2357,
    calc_method: 'Egyptian',
    asr_madhhab: 'Shafi',
    prayer_offsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  };

  it('rolls Fajr logical date cleanly before and after Fajr (and falls back to civil date on MIDNIGHT)', () => {
    // 2026-12-15 01:00 UTC = 03:00 Cairo (before Fajr ~05:11 Cairo) -> logical date 2026-12-14
    const beforeFajr = Date.parse('2026-12-15T01:00:00Z');
    expect(resolveMohasbaLogicalDate(beforeFajr, cairoSettings)).toBe('2026-12-14');

    // 2026-12-15 04:30 UTC = 06:30 Cairo (after Fajr) -> logical date 2026-12-15
    const afterFajr = Date.parse('2026-12-15T04:30:00Z');
    expect(resolveMohasbaLogicalDate(afterFajr, cairoSettings)).toBe('2026-12-15');

    // MIDNIGHT mode ignores Fajr
    expect(
      resolveMohasbaLogicalDate(beforeFajr, { ...cairoSettings, rollover_mode: 'MIDNIGHT' })
    ).toBe('2026-12-15');
  });

  it('computes strict 7-completed-days Dao Heart, scoring unlogged cells 0.0 and excluding DISABLED', () => {
    const serverNowMs = Date.parse('2026-12-15T10:00:00Z'); // currentLogicalDate = 2026-12-15 -> window 12-08..12-14
    const rules: Record<string, MohasbaActionRule> = {
      a1: { mode: 'DAO_HEART_ONLY', base_qi: 0, base_stones: 0, dao_heart_enabled: true },
    };

    const res = computeDaoHeart({
      serverNowMs,
      mohasbaSettings: cairoSettings,
      actions: [
        {
          id: 'a1',
          active_from: '2026-12-01',
          archived_at: null,
          default_disabled_days: [],
          disabled_days_schedule: [],
        },
      ],
      dailyLogs: [
        { action_id: 'a1', log_date: '2026-12-08', status: 'DONE' }, // 1.0
        { action_id: 'a1', log_date: '2026-12-09', status: 'QADAA_DONE' }, // 0.85
        { action_id: 'a1', log_date: '2026-12-10', status: 'PERCENT', percent_value: 50 }, // 0.5
        { action_id: 'a1', log_date: '2026-12-11', status: 'DISABLED' }, // excluded
        // 12-12, 12-13, 12-14 absent -> 0.0 each!
        // Today (12-15) DONE must NOT be included in completed 7-day window!
        { action_id: 'a1', log_date: '2026-12-15', status: 'DONE' },
      ],
      actionRules: rules,
      floorPct: 50,
      maxBonusPct: 20,
    });

    expect(res.currentLogicalDate).toBe('2026-12-15');
    expect(res.windowDates).toEqual([
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
    ]);
    // earned = 2.35 / 6 = 39.17% -> below 50% floor -> 0% positive-only bonus
    expect(res.denominator).toBe(6);
    expect(res.scorePct).toBeCloseTo(39.17, 2);
    expect(res.bonusPct).toBe(0);
  });

  it('returns 0% (never NaN) when denominator is 0, and exact +16% at 90% score (US-05)', () => {
    expect(computeDaoHeartBonusPct(90, 50, 20)).toBe(16);
    expect(computeDaoHeartBonusPct(30, 50, 20)).toBe(0);
    expect(computeDaoHeartBonusPct(100, 50, 20)).toBe(20);

    const empty = computeDaoHeart({
      serverNowMs: Date.parse('2026-12-15T10:00:00Z'),
      mohasbaSettings: cairoSettings,
      actions: [],
      dailyLogs: [],
      actionRules: {},
      floorPct: 50,
      maxBonusPct: 20,
    });
    expect(empty.scorePct).toBe(0);
    expect(empty.bonusPct).toBe(0);
  });

  it('resolves Mohasba Arabic title (title > label_ar > name > id) and disambiguates repeated titles by period', () => {
    expect(resolveMohasbaActionTitle({ id: 'u1', title: 'ورد القرآن', name: 'old' })).toBe('ورد القرآن');
    expect(resolveMohasbaActionTitle({ id: 'u2', label_ar: 'تسمية', name: 'fallback' })).toBe('تسمية');
    expect(resolveMohasbaActionTitle({ id: 'u3', name: 'اسم' })).toBe('اسم');
    expect(resolveMohasbaActionTitle({ id: 'u4' })).toBe('u4');

    const map = buildMohasbaActionNameMap(
      [
        { id: 'a1', title: 'الجماعة الأولى', period_id: 'p1', active_from: '2026-01-01', archived_at: null },
        { id: 'a2', title: 'الجماعة الأولى', period_id: 'p2', active_from: '2026-01-01', archived_at: null },
        { id: 'a3', title: 'ورد القرآن', period_id: 'p2', active_from: '2026-01-01', archived_at: null },
      ],
      [
        { id: 'p1', title: 'الصبح' },
        { id: 'p2', title: 'الظهر' },
      ]
    );

    expect(map.get('a1')).toBe('الجماعة الأولى (الصبح)');
    expect(map.get('a2')).toBe('الجماعة الأولى (الظهر)');
    expect(map.get('a3')).toBe('ورد القرآن');
  });
});
