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
export function duration(seconds: number) {
  const t = Math.floor(Math.max(0, seconds));
  return [Math.floor(t / 86400), Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60]
    .map(pad).join(':');
}

export function localTime(ms: number, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium',
    hourCycle: 'h23' }).format(ms).replace(' ', 'T');
}

// Try both offsets around a transition and round-trip to reject skipped local times.
export function instants(local: string, zone: string) {
  const wall = Date.parse(local + 'Z');
  if (!Number.isFinite(wall)) return [];
  const offsets = new Set([-86400000, 0, 86400000].map(delta => {
    const sample = wall + delta;
    return (Date.parse(localTime(sample, zone) + 'Z') - sample) / 60000;
  }));
  return [...offsets].flatMap(offsetMinutes => {
    const ms = wall - offsetMinutes * 60000;
    const clock = localTime(ms, zone);
    if (Date.parse(clock + 'Z') !== wall) return [];
    const n = Math.abs(offsetMinutes);
    const suffix = (offsetMinutes < 0 ? '-' : '+') + pad(Math.floor(n / 60)) + ':' + pad(n % 60);
    return [{ occurredAt: clock + suffix, offsetMinutes }];
  });
}
