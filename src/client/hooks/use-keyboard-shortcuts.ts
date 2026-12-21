'use client';

import { useEffect } from 'react';
import { resolveKeyboardShortcut, type ShortcutAction } from '@/domain/shortcuts';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function useKeyboardShortcuts(onAction: (action: ShortcutAction) => void): void {
  useEffect(() => {
    const handler = (ev: KeyboardEvent) => {
      if (isEditableTarget(ev.target) && ev.code !== 'Escape') return;
      const action = resolveKeyboardShortcut({
        code: ev.code,
        key: ev.key,
        ctrlKey: ev.ctrlKey,
        metaKey: ev.metaKey,
        altKey: ev.altKey,
        defaultPrevented: ev.defaultPrevented,
      });
      if (!action) return;
      ev.preventDefault();
      onAction(action);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onAction]);
}
