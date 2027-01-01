import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InnerWorld3DStageProps } from './InnerWorld3DStage';

const button = 'tap-target rounded-full px-3 text-xs font-semibold hover:bg-(--sky-surface) aria-pressed:bg-(--sky-gold) aria-pressed:text-(--sky-bg) disabled:opacity-40';
const glass = 'flex flex-wrap justify-center gap-1 rounded-3xl border border-(--sky-border) bg-(--sky-bg)/90 p-1 text-(--sky-ink) shadow-lg backdrop-blur-md';

export function StageOverlayControls({ props, gpu, orbit, toggleOrbit, reset }: {
  props: InnerWorld3DStageProps;
  gpu: boolean;
  orbit: boolean;
  toggleOrbit: () => void;
  reset: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { rank, currentRank: live = rank } = props;
  const [scrubRank, setScrubRank] = useState<number | null>(null);
  const pendingRankRef = useRef<number | null>(null);
  const latestRef = useRef({ live, onPreviewRankChange: props.onPreviewRankChange });
  const rafRef = useRef<number>(0);

  useLayoutEffect(() => {
    latestRef.current = { live, onPreviewRankChange: props.onPreviewRankChange };
  }, [live, props.onPreviewRankChange]);

  const displayedRank = scrubRank ?? rank;
  const preview = displayedRank < live;

  const commitRank = (n: number) => {
    pendingRankRef.current = null;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setScrubRank(null);
    const { live: currentLive, onPreviewRankChange } = latestRef.current;
    onPreviewRankChange?.(n >= currentLive ? null : Math.max(1, n));
  };

  const scheduleRank = (n: number) => {
    setScrubRank(n);
    pendingRankRef.current = n;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const next = pendingRankRef.current;
      pendingRankRef.current = null;
      setScrubRank(null);
      if (next !== null) {
        const { live: currentLive, onPreviewRankChange } = latestRef.current;
        onPreviewRankChange?.(next >= currentLive ? null : Math.max(1, next));
      }
    });
  };

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <footer className="space-y-2 p-3">
      {gpu && <div className={glass + ' md:absolute md:start-3 md:top-3 md:max-w-[36%]'}>
        <button type="button" className={button} aria-pressed={orbit} onClick={toggleOrbit}>دوران حر <bdi dir="ltr">360°</bdi></button>
        <button type="button" className={button} onClick={reset}>ضبط الكاميرا</button>
      </div>}
      {props.onScopeChange && <div role="group" aria-label="نطاق العالم" className={glass + ' md:absolute md:end-3 md:top-3 md:max-w-[37%]'}>
        {(['total','primary','cells'] as const).map(key =>
          <button type="button" key={key} className={button} aria-pressed={props.scope === key}
            onClick={() => props.onScopeChange?.(key)}>
            {key === 'total' ? 'الإجمالي' : key === 'primary' ? 'الأصلي' : <><bdi dir="ltr">50T</bdi> خلية</>}
          </button>)}
      </div>}
      {props.scope === 'cells' && displayedRank < 13 && <p className="text-center text-xs">الخلايا ساكنة حتى بناء الأساس.</p>}
      {props.onPreviewRankChange && live > 1 && <>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" className={button + ' border border-(--sky-border)'} aria-expanded={expanded || preview}
            onClick={() => { if (preview) commitRank(live); setExpanded(!expanded && !preview); }}>
            {preview && <span className="text-(--sky-gold)">● </span>}استعراض المراتب
          </button>
        {preview && <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-amber-200">
          معاينة تاريخية
          <button type="button" className={button} onClick={() => { commitRank(live); setExpanded(false); }}>العودة للمرتبة الحالية</button>
        </div>}
        </div>
        {(expanded || preview) && <div className="flex items-center gap-2">
          <button type="button" className={button} disabled={displayedRank <= 1} onClick={() => commitRank(displayedRank - 1)}>السابق</button>
          <input type="range" min={1} max={live} value={displayedRank} className="tap-target w-0 flex-1 accent-teal-300"
            aria-label="استعراض المراتب السابقة"
            onChange={e => scheduleRank(+e.target.value)}
            onPointerUp={e => commitRank(+e.currentTarget.value)}
            onPointerCancel={e => commitRank(+e.currentTarget.value)}
            onBlur={e => { if (scrubRank !== null) commitRank(+e.currentTarget.value); }} />
          <button type="button" className={button} disabled={displayedRank >= live} onClick={() => commitRank(displayedRank + 1)}>التالي</button>
        </div>}
      </>}
    </footer>
  );
}
