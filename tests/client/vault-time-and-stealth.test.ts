import { afterEach, describe, expect, it, vi } from 'vitest';
import { countdown, duration, instants, localMinute } from '@/client/vault/time';
import { createLongPressController } from '@/client/vault/stealth-trigger';

afterEach(() => {
  vi.useRealTimers();
});

describe('minute-only vault time utilities & crisis countdown', () => {
  it('formats abstinence duration as DD:HH:MM without seconds', () => {
    expect(duration(0)).toBe('00:00:00');
    expect(duration(59)).toBe('00:00:00');
    expect(duration(60)).toBe('00:00:01');
    expect(duration(86400 + 3600 + 60 + 45)).toBe('01:01:01');
  });

  it('formats crisis breathing countdown as MM:SS', () => {
    expect(countdown(0)).toBe('00:00');
    expect(countdown(599)).toBe('09:59');
    expect(countdown(600)).toBe('10:00');
    expect(countdown(3661)).toBe('01:01:01');
  });

  it('formats localMinute without seconds and resolves minute-only instants across DST', () => {
    expect(localMinute(Date.parse('2026-12-27T08:05:49Z'), 'Africa/Cairo')).toBe('2026-12-27T10:05');
    expect(instants('2026-12-27T10:05', 'Africa/Cairo')).toEqual([
      { occurredAt: '2026-12-27T10:05:00+02:00', offsetMinutes: 120 },
    ]);
    expect(instants('2026-03-08T02:30', 'America/New_York')).toEqual([]);
    expect(instants('2026-11-01T01:30', 'America/New_York')).toEqual([
      { occurredAt: '2026-11-01T01:30:00-04:00', offsetMinutes: -240 },
      { occurredAt: '2026-11-01T01:30:00-05:00', offsetMinutes: -300 },
    ]);
  });
});

describe('mobile stealth long-press controller', () => {
  it('fires after holdMs when held still and consumes the trailing click once', () => {
    vi.useFakeTimers();
    const onTrigger = vi.fn();
    const lp = createLongPressController({ holdMs: 1600, maxDriftPx: 20, onTrigger });
    const fakeEvent = { id: 'ev1' };

    lp.start(1, 100, 100, fakeEvent);
    lp.move(1, 110, 110); // ~14.1px <= 20px
    vi.advanceTimersByTime(1599);
    expect(onTrigger).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTrigger).toHaveBeenCalledWith(fakeEvent);
    expect(lp.consumeTriggered()).toBe(true);
    expect(lp.consumeTriggered()).toBe(false);
  });

  it('cancels on drift beyond maxDriftPx, early release, or second finger (multi-touch)', () => {
    vi.useFakeTimers();
    const onTrigger = vi.fn();
    const lp = createLongPressController({ holdMs: 1600, maxDriftPx: 20, onTrigger });

    // Drift cancel
    lp.start(1, 10, 10, {});
    lp.move(1, 35, 10);
    vi.advanceTimersByTime(2000);
    expect(onTrigger).not.toHaveBeenCalled();

    // Early release cancel
    lp.start(2, 10, 10, {});
    vi.advanceTimersByTime(1000);
    lp.end(2);
    vi.advanceTimersByTime(1000);
    expect(onTrigger).not.toHaveBeenCalled();

    // Multi-touch cancel
    lp.start(3, 10, 10, {});
    lp.start(4, 50, 50, {});
    vi.advanceTimersByTime(2000);
    expect(onTrigger).not.toHaveBeenCalled();
  });
});
