import { describe, expect, it } from 'vitest';
import { classifySettingsDiff } from '@/domain/cooling-off';
import { cloneDefaultSettings } from '@/domain/defaults';
import { computeBundleOffers, computeDebtGateStatus } from '@/domain/i18n/ar';
import { evaluateTribulationDay } from '@/domain/tribulation';
import { SettingsConfigSchema } from '@/domain/validation';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const extMath = require('../../extensions/toggl-seclusion-hud/shared/seclusion-math.js') as {
  computeStitchedCarryover: (
    lastStopped: { stoppedAtMs: number; rawStartMs?: number | null; totalSeconds: number; projectName: string } | null,
    newProjectName: string,
    nowMs: number,
    graceMinutes?: number,
    contextRule?: string,
    incomingRawStartMs?: number
  ) => number;
  computeGraceWindowState: (
    lastStopped: { stoppedAtMs: number; totalSeconds: number; projectName: string } | null,
    nowMs: number,
    graceMinutes?: number,
    qiBrackets?: Array<{ start_min: number; end_min: number | null; mult: number }>
  ) => {
    active: boolean;
    remainingSeconds: number;
    carryoverSeconds: number;
    preservedQiMult: number;
  };
  resolveEffectiveLastStopped: (
    localLastStopped: { stoppedAtMs: number; totalSeconds: number; projectName?: string } | null,
    hudConfig: { latest_block_end_at?: string | null; latest_block_active_seconds?: number } | null,
    nowMs: number,
    graceMinutes?: number
  ) => { stoppedAtMs: number; totalSeconds: number; projectName?: string } | null;
  classifyTimerControlLabel: (rawLabel: string) => 'stop' | 'start' | 'ambiguous' | 'none';
  classifyTimerButtonColor: (cssColor: string) => 'stop' | 'start' | 'none';
  resolveTopTimerRunningState: (signals: {
    hasIdlePlaceholder?: boolean;
    hasRunningPlaceholder?: boolean;
    topBarSeconds?: number;
    titleSeconds?: number | null;
    hasStopBtn?: boolean;
    hasStartBtn?: boolean;
    editing?: boolean;
  }) => boolean;
};

describe('behavioral economy, borrowing, grace day, and extension grace countdown', () => {
  it('computes debt surcharge (+20%), daily cap (-80), total floor (-240), and attractive bundle savings', () => {
    const cfg = cloneDefaultSettings();
    const bundles = computeBundleOffers(cfg.novel_gate);
    expect(bundles.find((b) => b.id === 'pack_5')?.savings_pct).toBe(11);
    expect(bundles.find((b) => b.id === 'pack_10')?.savings_pct).toBe(19);

    const statusOk = computeDebtGateStatus(cfg.novel_gate, 0, 0);
    expect(statusOk.debtCost).toBe(22);
    expect(statusOk.canBorrowNextChapter).toBe(true);
    expect(statusOk.remainingDailyBorrow).toBe(80);

    // 66 borrowed today + 22 = 88 > 80 daily limit -> blocked
    const statusDailyHit = computeDebtGateStatus(cfg.novel_gate, -66, 66);
    expect(statusDailyHit.canBorrowNextChapter).toBe(false);

    // -220 balance - 22 = -242 < -240 total cap -> blocked
    const statusTotalHit = computeDebtGateStatus(cfg.novel_gate, -220, 0);
    expect(statusTotalHit.canBorrowNextChapter).toBe(false);

    // Partial positive balance (10 stones) with 66 borrowed today: newlyBorrowed = 22 - 10 = 12 -> 66 + 12 = 78 <= 80 -> allowed
    const statusPartial = computeDebtGateStatus(cfg.novel_gate, 10, 66);
    expect(statusPartial.canBorrowNextChapter).toBe(true);
  });

  it('guards debt/ice-breaker/grace-pass loosening under 24h cooling-off while allowing immediate tightening', () => {
    const base = cloneDefaultSettings();
    const loosened = cloneDefaultSettings();
    loosened.novel_gate.debt_max_total = 400;
    loosened.novel_gate.debt_daily_limit = 120;
    loosened.novel_gate.debt_surcharge_pct = 10;
    loosened.toggl.ice_breaker_stones = 30;
    loosened.toggl.ice_breaker_min_minutes = 10;
    loosened.tribulation.grace_pass_max_bank = 3;

    const res = classifySettingsDiff(base, loosened, true);
    const queuedKeys = res.queuedCoolingOff.map((q) => q.setting_key);
    expect(queuedKeys).toEqual(
      expect.arrayContaining([
        'novel_gate.debt_max_total',
        'novel_gate.debt_daily_limit',
        'novel_gate.debt_surcharge_pct',
        'toggl.ice_breaker_stones',
        'toggl.ice_breaker_min_minutes',
        'tribulation.grace_pass_max_bank',
      ])
    );
    expect(res.immediateConfig.novel_gate.debt_max_total).toBe(240);
    expect(res.immediateConfig.toggl.ice_breaker_stones).toBe(15);

    const tightened = cloneDefaultSettings();
    tightened.novel_gate.debt_max_total = 160;
    tightened.novel_gate.debt_surcharge_pct = 30;
    const tightRes = classifySettingsDiff(base, tightened, true);
    expect(tightRes.queuedCoolingOff).toHaveLength(0);
    expect(tightRes.immediateConfig.novel_gate.debt_max_total).toBe(160);
    expect(tightRes.immediateConfig.novel_gate.debt_surcharge_pct).toBe(30);
  });

  it('parses legacy settings_versions payloads cleanly with Zod .default(...) values', () => {
    const legacy = cloneDefaultSettings() as unknown as {
      novel_gate: Record<string, unknown>;
      toggl: Record<string, unknown>;
      tribulation: Record<string, unknown>;
    };
    delete legacy.novel_gate.debt_enabled;
    delete legacy.novel_gate.debt_max_total;
    delete legacy.novel_gate.debt_daily_limit;
    delete legacy.novel_gate.debt_surcharge_pct;
    delete legacy.novel_gate.debt_warmup_minutes;
    delete legacy.toggl.ice_breaker_enabled;
    delete legacy.toggl.ice_breaker_min_minutes;
    delete legacy.toggl.ice_breaker_stones;
    delete legacy.tribulation.grace_pass_max_bank;

    const parsed = SettingsConfigSchema.parse(legacy);
    expect(parsed.novel_gate.debt_enabled).toBe(true);
    expect(parsed.novel_gate.debt_max_total).toBe(240);
    expect(parsed.toggl.ice_breaker_min_minutes).toBe(25);
    expect(parsed.tribulation.grace_pass_max_bank).toBe(2);
  });

  it('exempts Grace Day from Tribulation penalty with status exempt_grace_day', () => {
    const cfg = cloneDefaultSettings().tribulation;
    const res = evaluateTribulationDay({
      evalDate: '2026-12-24',
      config: cfg,
      actualSeconds: 0,
      hasLeaveTalisman: false,
      hasGraceDay: true,
      innerDemonWardActive: false,
      currentStoneBalance: 120,
      currentCumulativeQi: 8270,
      currentRealmFloorQi: 8000,
    });
    expect(res.status).toBe('exempt_grace_day');
    expect(res.qiPenalty).toBe(0);
    expect(res.stonePenalty).toBe(0);
    expect(res.daoHeartDebuff).toBe(0);
  });

  it('computes active grace countdown and preserves stitched carryover immediately upon fast restart', () => {
    const stopped = {
      stoppedAtMs: 5_000_000,
      rawStartMs: 2_000_000,
      totalSeconds: 3000, // 50 minutes
      projectName: 'College Studying',
    };
    const grace = extMath.computeGraceWindowState(stopped, 5_060_000, 7);
    expect(grace.active).toBe(true);
    expect(grace.remainingSeconds).toBe(360);
    expect(grace.carryoverSeconds).toBe(3000);
    expect(grace.preservedQiMult).toBe(1.3);

    const expired = extMath.computeGraceWindowState(stopped, 5_500_000, 7);
    expect(expired.active).toBe(false);
    expect(expired.remainingSeconds).toBe(0);

    // Fast restart 2 seconds after stop (within 3s debounce tolerance) MUST stitch immediately
    const fastRestartCarry = extMath.computeStitchedCarryover(
      stopped,
      'College Studying',
      5_002_000,
      7,
      'same_project',
      5_001_000
    );
    expect(fastRestartCarry).toBe(3000);

    // Late project selection: session 2 started at +6m30s (within 7m grace), user selected project 40s later (+7m10s)
    // Gap MUST be measured from session 2 start (6m30s <= 7m), NOT from nowMs (7m10s)!
    const lateProjectCarry = extMath.computeStitchedCarryover(
      stopped,
      'College Studying',
      5_000_000 + 430_000,
      7,
      'same_project',
      5_000_000 + 390_000
    );
    expect(lateProjectCarry).toBe(3000);

    // Shared resolveEffectiveLastStopped: falls back to server latest block when local is null, picks newer when both valid
    const srvNow = Date.parse('2026-12-25T07:48:00.000Z');
    const srvOnly = extMath.resolveEffectiveLastStopped(
      null,
      { latest_block_end_at: '2026-12-25T07:45:00.000Z', latest_block_active_seconds: 3677 },
      srvNow,
      7
    );
    expect(srvOnly?.totalSeconds).toBe(3677);

    const localNewer = extMath.resolveEffectiveLastStopped(
      { stoppedAtMs: Date.parse('2026-12-25T07:46:30.000Z'), totalSeconds: 4200, projectName: 'College Studying' },
      { latest_block_end_at: '2026-12-25T07:45:00.000Z', latest_block_active_seconds: 3677 },
      srvNow,
      7
    );
    expect(localNewer?.totalSeconds).toBe(4200);

    const expiredBoth = extMath.resolveEffectiveLastStopped(
      { stoppedAtMs: srvNow - 10 * 60_000, totalSeconds: 1800, projectName: 'College Studying' },
      { latest_block_end_at: '2026-12-25T07:30:00.000Z', latest_block_active_seconds: 3677 },
      srvNow,
      7
    );
    expect(expiredBoth).toBeNull();
  });

  it('strictly separates Toggl Stop vs Start controls and never false-matches Stopwatch or Start/Stop labels', () => {
    expect(extMath.classifyTimerControlLabel('Stop time entry')).toBe('stop');
    expect(extMath.classifyTimerControlLabel('stop-timer-button')).toBe('stop');
    expect(extMath.classifyTimerControlLabel('Start time entry')).toBe('start');
    expect(extMath.classifyTimerControlLabel('start-timer-button')).toBe('start');
    // Critical regressions from real Toggl DOM:
    expect(extMath.classifyTimerControlLabel('Stopwatch')).toBe('none');
    expect(extMath.classifyTimerControlLabel('Stopwatch mode')).toBe('none');
    expect(extMath.classifyTimerControlLabel('Switch to timer mode')).toBe('none');
    expect(extMath.classifyTimerControlLabel('start-stop-timer-button')).toBe('ambiguous');
    expect(extMath.classifyTimerControlLabel('Continue time entry')).toBe('none');

    // Circular button color fallback (red Stop vs purple Start vs neutral gray icons)
    expect(extMath.classifyTimerButtonColor('rgb(229, 77, 66)')).toBe('stop');
    expect(extMath.classifyTimerButtonColor('rgb(201, 92, 230)')).toBe('start');
    expect(extMath.classifyTimerButtonColor('rgb(110, 103, 120)')).toBe('none');
    expect(extMath.classifyTimerButtonColor('rgba(0, 0, 0, 0)')).toBe('none');

    // Multi-signal running state decision (works even when Toggl uses React-only tooltips / custom SVG buttons)
    expect(
      extMath.resolveTopTimerRunningState({
        hasIdlePlaceholder: true,
        hasRunningPlaceholder: false,
        topBarSeconds: 0,
        titleSeconds: null,
        hasStopBtn: false,
        hasStartBtn: false,
      })
    ).toBe(false);
    expect(
      extMath.resolveTopTimerRunningState({
        hasIdlePlaceholder: false,
        hasRunningPlaceholder: true,
        topBarSeconds: 0,
        titleSeconds: null,
        hasStopBtn: false,
        hasStartBtn: false,
      })
    ).toBe(true);
    expect(
      extMath.resolveTopTimerRunningState({
        hasIdlePlaceholder: false,
        hasRunningPlaceholder: false,
        topBarSeconds: 1801,
        titleSeconds: 1801,
        hasStopBtn: false,
        hasStartBtn: false,
      })
    ).toBe(true);
    expect(
      extMath.resolveTopTimerRunningState({
        hasIdlePlaceholder: true,
        hasRunningPlaceholder: false,
        topBarSeconds: 0,
        titleSeconds: null,
        hasStopBtn: true,
        hasStartBtn: true,
      })
    ).toBe(false);
  });
});
