'use client';

import dynamic from 'next/dynamic';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useCultivationUi, useCultivationData } from '@/client/store/cultivation-provider';
import { listenForLock } from '@/client/vault/lease';
import { isStealthShortcut } from '@/client/vault/stealth-trigger';
import type { Transport } from '@/client/vault/transport';

const VaultOverlay = dynamic(() => import('./VaultOverlay'), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-[100] grid place-items-center bg-(--sky-bg)" dir="rtl">
    <button className="tap-target rounded-xl bg-(--crimson) px-5 text-white"
      onClick={() => window.dispatchEvent(new Event('ct:dismiss'))}>إخفاء</button>
  </div>,
});

export function VaultBoundary({ onOpenChange }: { onOpenChange: (value: boolean) => void }) {
  const { setAtlasOpen } = useCultivationUi();
  const { refreshBootstrap } = useCultivationData();
  const cover = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Transport | null>(null);

  useLayoutEffect(() => {
    const curtain = cover.current!;
    let pending = false;
    let generation = 0;
    let client: Transport | undefined;
    let focus: HTMLElement | null = null;
    let suspended = false;
    let disposed = false;

    function reveal() {
      if (disposed || suspended || document.hidden || pending) return;
      curtain.hidden = true;
      if (!focus) return;
      const target = focus.isConnected ? focus : document.querySelector<HTMLElement>('[data-rank-badge]');
      target?.focus({ preventScroll: true });
      focus = null;
    }

    function clear() {
      generation++;
      pending = false;
      client = undefined;
      if (disposed) return;
      curtain.hidden = false;
      flushSync(() => {
        setActive(null);
        onOpenChange(false);
      });
      reveal();
    }

    function lock(broadcast = true) {
      if (!pending) return;
      curtain.hidden = false;
      if (client) client.lease.lock(broadcast);
      else clear();
    }

    function dismiss() { lock(); }
    function activate(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const detail = event.detail;
      const isPointer = typeof PointerEvent !== 'undefined' && detail instanceof PointerEvent;
      const isTrustedBadgeEvent =
        (detail instanceof MouseEvent || isPointer) &&
        detail.isTrusted &&
        (detail.target instanceof Element ? Boolean(detail.target.closest('[data-rank-badge]')) : true);
      if (isTrustedBadgeEvent) {
        void open();
      }
    }
    function guardBadge(event: MouseEvent) {
      if (pending && (event.target as Element)?.closest?.('[data-rank-badge]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    async function open() {
      if (pending || document.hidden || suspended || document.querySelector('[aria-modal="true"]')) return;
      pending = true;
      const id = ++generation;
      focus = document.activeElement?.closest<HTMLElement>('[data-rank-badge]') ??
        document.querySelector<HTMLElement>('[data-rank-badge]:not([data-mirror])');
      const atlasDialog = document.querySelector<HTMLDialogElement>('dialog[data-atlas-dialog][open]');
      if (atlasDialog) {
        atlasDialog.close();
        setAtlasOpen(false);
      }
      try {
        const { createTransport } = await import('@/client/vault/transport');
        if (id !== generation) return;
        client = createTransport(clear);
        const opened = await client.open();
        if (id !== generation) return;
        if (!opened || document.hidden || document.querySelector('[aria-modal="true"],dialog[open]')) return lock();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        setActive(client);
        onOpenChange(true);
      } catch {
        if (id === generation) lock(false);
      }
    }

    function key(event: KeyboardEvent) {
      const escape = event.key === 'Escape' && pending;
      if (!escape && !(event.isTrusted && isStealthShortcut(event))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (escape) lock();
      else void open();
    }
    function suspend() {
      suspended = true;
      lock();
    }
    function resume() {
      suspended = false;
      reveal();
    }
    function visibility() { if (document.hidden) suspend(); else resume(); }
    function show(event: PageTransitionEvent) {
      if (event.persisted) suspend();
      resume();
    }
    const unsubscribe = listenForLock(() => lock(false));
    window.addEventListener('keydown', key, true);
    window.addEventListener('click', guardBadge, true);
    window.addEventListener('ct:dismiss', dismiss);
    window.addEventListener('ct:rank-activate', activate);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', show);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('freeze', suspend);
    document.addEventListener('resume', resume);
    return () => {
      disposed = true;
      unsubscribe();
      lock();
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('click', guardBadge, true);
      window.removeEventListener('ct:dismiss', dismiss);
      window.removeEventListener('ct:rank-activate', activate);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', show);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('freeze', suspend);
      document.removeEventListener('resume', resume);
    };
  }, [onOpenChange, setAtlasOpen]);

  return <>
    <div ref={cover} hidden aria-hidden="true" className="fixed inset-0 z-[2147483647] bg-[#070e1a]" />
    {active && <VaultOverlay client={active} onPublicBalanceMutated={() => void refreshBootstrap(true)} />}
  </>;
}
