import { describe, expect, it } from 'vitest';
import { formatHmsDuration } from '@/domain/i18n/ar';

describe('formatHmsDuration', () => {
  it('formats zero, negative, and non-finite inputs safely as 00:00:00', () => {
    expect(formatHmsDuration(0)).toBe('00:00:00');
    expect(formatHmsDuration(-42)).toBe('00:00:00');
    expect(formatHmsDuration(Number.NaN)).toBe('00:00:00');
    expect(formatHmsDuration(Number.POSITIVE_INFINITY)).toBe('00:00:00');
  });

  it('formats seconds, minutes, hours, and multi-digit hours with zero padding', () => {
    expect(formatHmsDuration(59)).toBe('00:00:59');
    expect(formatHmsDuration(60)).toBe('00:01:00');
    expect(formatHmsDuration(3000)).toBe('00:50:00');
    expect(formatHmsDuration(3900)).toBe('01:05:00');
    expect(formatHmsDuration(4500)).toBe('01:15:00');
    expect(formatHmsDuration(36610)).toBe('10:10:10');
  });

  it('rounds fractional seconds cleanly', () => {
    expect(formatHmsDuration(59.6)).toBe('00:01:00');
    expect(formatHmsDuration(3599.6)).toBe('01:00:00');
  });
});
