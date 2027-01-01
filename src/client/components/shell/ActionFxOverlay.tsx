'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useCultivationUi } from '@/client/store/cultivation-provider';
import { subscribeStageEvents, type StageActionEvent } from '@/client/store/stage-events';
import type { StageActionDeltas } from '../inner-world/stage/recipes';
import styles from './ActionFxOverlay.module.css';

const colors = {
  pill: '#ffce62', claim: '#68edbb', upgrade: '#69ffec', refine: '#c7acff',
  breakthrough: '#ff5769', equip: '#9bdcff', deed: '#ffd78b', scope: '#8bcaff', tap: '#65ffd8',
};
const units = { qi: 'Qi', stones: 'حجر', essence: 'جوهر', contribution: 'مساهمة', credits: 'رصيد' };

function Emblem() {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={styles.emblem}>
      <path fill="#184355" stroke="currentColor" d="M4 54Q6 34 24 31L32 38 40 31Q58 34 60 54Q32 64 4 54Z" />
      <path fill="none" stroke="#f6cd83" strokeWidth="2" d="M18 34L36 53M46 34L24 58" />
      <path fill="#edcda8" d="M19 18Q19 5 32 5T45 18V25Q43 38 32 38T19 25Z" />
      <path fill="#081624" stroke="currentColor" d="M18 23Q13 4 31 3Q50 2 46 23L42 14Q32 11 22 14Z" />
      <path stroke="#ffda80" strokeWidth="2" fill="none" d="M19 13Q32 9 45 13" />
      <path fill="#0c1923" d="M19 20Q23 31 32 31T45 20L44 32Q42 39 32 43Q22 39 20 32Z" />
    </svg>
  );
}

function Deltas({ values }: { values: StageActionDeltas }) {
  return <div className="flex flex-wrap gap-x-3 text-xs font-bold tabular-nums">
    {(Object.keys(units) as Array<keyof StageActionDeltas>).map(key => {
      const amount = values[key];
      if (!amount || !Number.isFinite(amount)) return null;
      const signed = `${amount > 0 ? '+' : ''}${amount}`;
      return key === 'qi'
        ? <bdi key={key} dir="ltr">{signed} Qi</bdi>
        : <span key={key}><bdi dir="ltr">{signed}</bdi> {units[key]}</span>;
    })}
  </div>;
}

function Reaction({
  event,
  expiresAt,
  dismiss,
}: {
  event: StageActionEvent;
  expiresAt: number;
  dismiss: (key: number) => void;
}) {
  const { kind, titleAr, subtitleAr, deltas, accentHex } = event;
  useEffect(() => {
    const remaining = Math.max(0, expiresAt - Date.now());
    const timer = setTimeout(() => dismiss(event.key), remaining);
    return () => clearTimeout(timer);
  }, [event.key, expiresAt, dismiss]);
  const accent = accentHex && /^#[\da-f]{6}$/i.test(accentHex) ? accentHex : colors[kind];
  return (
    <div data-kind={kind} style={{ '--accent': accent } as CSSProperties}>
      <div aria-hidden="true" className={styles.burst}>
        <div className={styles.ring} />
        {Array.from({ length: 16 }, (_, i) =>
          <i key={i} style={{ '--angle': i * 22.5 + 'deg', '--delay': (i % 4) * 45 + 'ms' } as CSSProperties} />
        )}
      </div>
      <div className={styles.card}>
        <Emblem />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <strong className="text-sm" style={{ color: 'var(--sky-ink)' }}>{titleAr}</strong>
          {subtitleAr && <div className="text-xs" style={{ color: 'var(--sky-muted)' }}>{subtitleAr}</div>}
          {deltas && <Deltas values={deltas} />}
        </div>
      </div>
    </div>
  );
}

export function ActionFxOverlay() {
  const { motionMode, activeBreakthroughCelebration } = useCultivationUi();
  const [list, setList] = useState<Array<{ event: StageActionEvent; expiresAt: number }>>([]);
  const blockedRef = useRef(Boolean(activeBreakthroughCelebration));
  useEffect(() => {
    blockedRef.current = Boolean(activeBreakthroughCelebration);
    if (!activeBreakthroughCelebration) {
      const id = window.setTimeout(() => {
        const now = Date.now();
        setList((prev) => {
          const next = prev.filter((item) => item.expiresAt > now);
          return next.length === prev.length ? prev : next;
        });
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [activeBreakthroughCelebration]);
  const dismiss = useCallback((key: number) => {
    setList((prev) => prev.filter((item) => item.event.key !== key));
  }, []);
  useEffect(() => subscribeStageEvents((event) => {
    if (blockedRef.current) return;
    const now = Date.now();
    setList((prev) => [...prev.filter((item) => item.expiresAt > now).slice(-1), { event, expiresAt: now + 2800 }]);
  }), []);
  if (activeBreakthroughCelebration) return null;
  return (
    <aside dir="rtl" aria-live="polite" aria-relevant="additions" data-motion={motionMode}
      className={styles.overlay}>
      {list.map(({ event, expiresAt }) => (
        <Reaction key={event.key} event={event} expiresAt={expiresAt} dismiss={dismiss} />
      ))}
    </aside>
  );
}
