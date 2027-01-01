'use client';

import { useCultivation } from '@/client/store/cultivation-provider';
import { useEffect, useRef } from 'react';
import { createLongPressController, createTapCounter } from '@/client/vault/stealth-trigger';

// The native Atlas dialog temporarily mirrors the same control in the top layer.
const taps = createTapCounter({ required: 7, windowMs: 5000 });

function onStealthOpen(triggerEvent: MouseEvent | PointerEvent) {
  window.dispatchEvent(new CustomEvent('ct:rank-activate', { detail: triggerEvent }));
}

export function RankBadge({ mirror = false }: { mirror?: boolean }) {
  const { data, toggleAtlas, atlasOpen, activeTab, overlay, setAtlasOpen } = useCultivation();
  const pointer = useRef({ id: -1, x: 0, y: 0, cancelled: false });
  const atlasTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const atlasOpenRef = useRef(atlasOpen);
  const setAtlasOpenRef = useRef(setAtlasOpen);

  useEffect(() => {
    atlasOpenRef.current = atlasOpen;
    setAtlasOpenRef.current = setAtlasOpen;
  }, [atlasOpen, setAtlasOpen]);

  const clearAtlasTimer = () => {
    if (atlasTimer.current !== null) {
      clearTimeout(atlasTimer.current);
      atlasTimer.current = null;
    }
  };

  const longPressRef = useRef<ReturnType<typeof createLongPressController<PointerEvent>> | null>(null);

  useEffect(() => {
    const controller = createLongPressController<PointerEvent>({
      holdMs: 1600,
      maxDriftPx: 20,
      onTrigger(nativeEv) {
        clearAtlasTimer();
        taps.reset();
        if (!nativeEv.isTrusted) return;
        if (atlasOpenRef.current) setAtlasOpenRef.current(false);
        onStealthOpen(nativeEv);
      },
    });
    longPressRef.current = controller;
    return () => {
      clearAtlasTimer();
      controller.cancel();
      longPressRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mirror) return;
    taps.reset();
    clearAtlasTimer();
    longPressRef.current?.cancel();
    const resetAll = () => {
      clearAtlasTimer();
      longPressRef.current?.cancel();
      taps.reset();
    };
    const outside = (event: Event) => {
      const el = event.target as Element | null;
      if (el?.closest?.('[data-rank-badge]')) return;
      if (event.type === 'focusin' && el?.closest?.('dialog[data-atlas-dialog][open]')) return;
      resetAll();
    };
    window.addEventListener('blur', resetAll);
    window.addEventListener('pagehide', resetAll);
    document.addEventListener('visibilitychange', resetAll);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('cancel', resetAll, true);
    return () => {
      window.removeEventListener('blur', resetAll);
      window.removeEventListener('pagehide', resetAll);
      document.removeEventListener('visibilitychange', resetAll);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('cancel', resetAll, true);
      resetAll();
    };
  }, [activeTab, overlay, mirror]);

  if (!data) return null;
  const rank = data.accountState.current_realm_rank;
  return (
    <button
      type="button"
      data-rank-badge=""
      data-mirror={mirror ? 'true' : undefined}
      aria-haspopup="dialog"
      aria-expanded={atlasOpen}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        clearAtlasTimer();
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cancelled: false };
        if (e.isTrusted && (e.pointerType !== 'mouse' || e.button === 0)) {
          longPressRef.current?.start(e.pointerId, e.clientX, e.clientY, e.nativeEvent);
        }
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        longPressRef.current?.move(e.pointerId, e.clientX, e.clientY);
        if (e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 28) {
          p.cancelled = true;
        }
      }}
      onPointerUp={(e) => {
        longPressRef.current?.end(e.pointerId);
      }}
      onPointerLeave={(e) => {
        longPressRef.current?.end(e.pointerId);
      }}
      onPointerCancel={(e) => {
        pointer.current.cancelled = true;
        clearAtlasTimer();
        longPressRef.current?.end(e.pointerId);
        taps.reset();
      }}
      onClick={(event) => {
        if (longPressRef.current?.consumeTriggered()) {
          event.preventDefault();
          return;
        }
        if (event.detail && pointer.current.cancelled) {
          clearAtlasTimer();
          return taps.reset();
        }
        clearAtlasTimer();
        if (event.isTrusted && taps.tap()) {
          if (atlasOpen) setAtlasOpen(false);
          onStealthOpen(event.nativeEvent);
          return;
        }
        event.currentTarget.focus({ preventScroll: true });
        if (taps.size() === 1) {
          atlasTimer.current = setTimeout(() => {
            atlasTimer.current = null;
            toggleAtlas();
          }, 380);
        }
      }}
      aria-label={`المرتبة ${rank} من 39، عرض أطلس المراتب`}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      className="tap-target relative shrink-0 select-none touch-manipulation rounded-full border border-(--sky-border) bg-(--sky-surface) px-2 text-xs font-bold text-(--sky-gold)"
    >
      <bdi dir="ltr">#{rank}/39</bdi>
      {(data.realmProgress.canBreakthrough || Boolean(data.wave3?.sealPendingHint ?? data.sealPendingHint)) && (
        <span aria-hidden="true" className="absolute end-1 top-0 size-2 rounded-full bg-(--sky-gold)" />
      )}
    </button>
  );
}
