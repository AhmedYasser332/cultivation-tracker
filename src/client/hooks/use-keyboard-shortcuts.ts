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

export function shortcutAllowed(action: ShortcutAction, editable: boolean, modal: boolean, palette: boolean) {
  if (action === 'toggle:palette' && palette) return true;
  return !modal && (!editable || action === 'close:overlay');
}

export function useKeyboardShortcuts(onAction: (action: ShortcutAction) => void): void {
  useEffect(() => {
    const handler = (ev: KeyboardEvent) => {
      const action = resolveKeyboardShortcut(ev);
      if (!action) return;
      const modal = document.querySelector('dialog:modal, [aria-modal="true"]');
      if (!shortcutAllowed(action, isEditableTarget(ev.target), !!modal, !!modal?.querySelector('[data-command-palette]'))) return;
      ev.preventDefault();
      onAction(action);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onAction]);
}
