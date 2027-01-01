import { useEffect, useState } from 'react';
import type { Lease } from './lease';

export function useClock(lease: Lease) {
  const [now, setNow] = useState(lease.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(lease.now()), 1000);
    return () => clearInterval(timer);
  }, [lease]);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function durationParts(seconds: number) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return { days: Math.floor(t / 86400), hours: Math.floor(t / 3600) % 24, minutes: Math.floor(t / 60) % 60 };
}

/** Seal abstinence duration without seconds: DD:HH:MM. */
export function duration(seconds: number) {
  const { days, hours, minutes } = durationParts(seconds);
  return [days, hours, minutes].map(pad)
    .join(':');
}

/** Active crisis breathing countdown with seconds: MM:SS (or HH:MM:SS if >= 1 hour). */
export function countdown(seconds: number) {
  const t = Math.floor(Math.max(0, seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor(t / 60) % 60;
  const s = t % 60;
  return h > 0 ? [h, m, s].map(pad).join(':') : [m, s].map(pad).join(':');
}

export function localTime(ms: number, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    dateStyle: 'short',
    timeStyle: 'medium',
    hourCycle: 'h23',
  })
    .format(ms)
    .replace(' ', 'T');
}

/** Local wall-clock timestamp truncated to minute precision: YYYY-MM-DDTHH:MM. */
export function localMinute(ms: number, zone: string) {
  return localTime(ms, zone).slice(0, 16);
}

// Try both offsets around a transition and round-trip to reject skipped local times.
// Accepts both minute-precision ("YYYY-MM-DDTHH:MM") and second-precision ("YYYY-MM-DDTHH:MM:SS").
export function instants(local: string, zone: string) {
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? `${local}:00` : local;
  const wall = Date.parse(normalized + 'Z');
  if (!Number.isFinite(wall)) return [];
  const offsets = new Set(
    [-86400000, 0, 86400000].map((delta) => {
      const sample = wall + delta;
      return (Date.parse(localTime(sample, zone) + 'Z') - sample) / 60000;
    })
  );
  return [...offsets].flatMap((offsetMinutes) => {
    const ms = wall - offsetMinutes * 60000;
    const clock = localTime(ms, zone);
    if (Date.parse(clock + 'Z') !== wall) return [];
    const n = Math.abs(offsetMinutes);
    const suffix = (offsetMinutes < 0 ? '-' : '+') + pad(Math.floor(n / 60)) + ':' + pad(n % 60);
    return [{ occurredAt: clock + suffix, offsetMinutes }];
  });
}
