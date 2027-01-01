'use client';

import { useLayoutEffect, useRef } from 'react';
import { useCultivationUi } from '@/client/store/cultivation-provider';
import { isReducedMotionActive } from '@/client/lib/motion';
import { RealmAtlasPanel } from './RealmAtlasPanel';
import { RankBadge } from './RankBadge';

export function AtlasDrawer() {
  const ref = useRef<HTMLDialogElement>(null);
  const { setAtlasOpen, motionMode } = useCultivationUi();
  const initialMotionRef = useRef(motionMode);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    const trigger = document.querySelector<HTMLElement>('[data-rank-badge]:not([data-mirror])');
    const mirror = dialog.firstElementChild as HTMLElement;
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      mirror.hidden = false;
      mirror.style.left = rect.left + 'px';
      mirror.style.top = rect.top + 'px';
      if (rect.bottom <= window.innerHeight / 3) dialog.style.paddingTop = rect.bottom + 'px';
    }
    dialog.showModal();
    dialog.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
    if (!isReducedMotionActive(initialMotionRef.current)) {
      dialog.lastElementChild?.animate([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], { duration: 200, easing: 'ease-out' });
    }
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      data-atlas-dialog=""
      aria-label="أطلس المراتب"
      onCancel={() => setAtlasOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setAtlasOpen(false);
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(420px,100%)] max-w-none border-0 bg-(--spine-bg) p-0 backdrop:bg-(--backdrop)"
    >
      <div hidden className="fixed z-10">
        <RankBadge mirror />
      </div>
      <RealmAtlasPanel />
    </dialog>
  );
}
