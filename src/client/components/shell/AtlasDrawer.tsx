'use client';

import { useLayoutEffect, useRef } from 'react';
import { useCultivation } from '@/client/store/cultivation-provider';
import { RealmAtlasPanel } from './RealmAtlasPanel';

export function AtlasDrawer() {
  const ref = useRef<HTMLDialogElement>(null);
  const { setAtlasOpen } = useCultivation();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.motion !== 'reduced') {
      dialog.animate([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], { duration: 200, easing: 'ease-out' });
    }
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-label="أطلس المراتب" onCancel={() => setAtlasOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) setAtlasOpen(false); }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(420px,100%)] max-w-none border-0 bg-(--spine-bg) p-0 backdrop:bg-(--backdrop)">
      <RealmAtlasPanel />
    </dialog>
  );
}
