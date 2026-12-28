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
      const action = resolveKeyboardShortcut(ev);
      // Let native dialogs and AppDialog run their own Escape cleanup.
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (isEditableTarget(ev.target) && action !== 'close:overlay') return;
      if (!action) return;
      ev.preventDefault();
      onAction(action);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onAction]);
}
