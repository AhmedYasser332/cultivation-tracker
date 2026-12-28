'use client';

import { useCultivation } from '@/client/store/cultivation-provider';
import { useEffect, useRef } from 'react';
import { createTapCounter } from '@/client/vault/stealth-trigger';

// The native Atlas dialog temporarily owns the same control in the top layer.
const taps = createTapCounter({ required: 7, windowMs: 3500 });
function onStealthOpen(click: MouseEvent) {
  window.dispatchEvent(new CustomEvent('ct:rank-activate', { detail: click }));
}

export function RankBadge({ mirror = false }: { mirror?: boolean }) {
  const { data, toggleAtlas, atlasOpen, activeTab, overlay, setAtlasOpen } = useCultivation();
  const pointer = useRef({ x: 0, y: 0, cancelled: false });
  useEffect(() => {
    if (mirror) return;
    taps.reset();
    const outside = (event: Event) => {
      if (!(event.target as Element)?.closest?.('[data-rank-badge]')) taps.reset();
    };
    window.addEventListener('blur', taps.reset);
    window.addEventListener('pagehide', taps.reset);
    document.addEventListener('visibilitychange', taps.reset);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('cancel', taps.reset, true);
    return () => {
      window.removeEventListener('blur', taps.reset);
      window.removeEventListener('pagehide', taps.reset);
      document.removeEventListener('visibilitychange', taps.reset);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('cancel', taps.reset, true);
      taps.reset();
    };
  }, [activeTab, overlay, mirror]);
  if (!data) return null;
  const rank = data.accountState.current_realm_rank;
  return (
    <button type="button" data-rank-badge="" aria-haspopup="dialog" aria-expanded={atlasOpen}
      onPointerDown={e => { pointer.current = { x: e.clientX, y: e.clientY, cancelled: false }; }}
      onPointerMove={e => {
        const p = pointer.current;
        if (e.buttons && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) p.cancelled = true;
      }}
      onPointerCancel={() => { pointer.current.cancelled = true; taps.reset(); }}
      onClick={event => {
        if (event.detail && pointer.current.cancelled) return taps.reset();
        if (event.isTrusted && taps.tap()) {
          if (atlasOpen) setAtlasOpen(false);
          onStealthOpen(event.nativeEvent);
          return;
        }
        event.currentTarget.focus({ preventScroll: true });
        toggleAtlas();
      }}
      aria-label={`المرتبة ${rank} من 39، عرض أطلس المراتب`}
      className="tap-target relative shrink-0 touch-manipulation rounded-full border border-(--sky-border) bg-(--sky-surface) px-2 text-xs font-bold text-(--sky-gold)">
      <bdi dir="ltr">#{rank}/39</bdi>
      {(data.realmProgress.canBreakthrough || Boolean(data.wave3?.sealPendingHint ?? data.sealPendingHint)) &&
        <span aria-hidden="true" className="absolute end-1 top-0 size-2 rounded-full bg-(--sky-gold)" />}
    </button>
  );
}
