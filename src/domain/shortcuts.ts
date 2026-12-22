export type ShortcutAction =
  | 'nav:sanctum'
  | 'nav:sect'
  | 'nav:shop'
  | 'nav:ledger'
  | 'nav:settings'
  | 'open:manual'
  | 'action:sync'
  | 'open:themes'
  | 'toggle:atlas'
  | 'open:help'
  | 'close:overlay';

export interface ShortcutDefinition {
  action: ShortcutAction;
  code?: string;
  altCodes?: readonly string[];
  keys?: readonly string[];
  displayKey: string;
  label_ar: string;
}

export const DESKTOP_SHORTCUTS: readonly ShortcutDefinition[] = [
  { action: 'nav:sanctum', code: 'Digit1', altCodes: ['Numpad1'], displayKey: '1', label_ar: 'الانتقال إلى المحراب والعالم الداخلي' },
  { action: 'nav:sect', code: 'Digit2', altCodes: ['Numpad2'], displayKey: '2', label_ar: 'الانتقال إلى قاعة الطائفة' },
  { action: 'nav:shop', code: 'Digit3', altCodes: ['Numpad3'], displayKey: '3', label_ar: 'الانتقال إلى المتجر وبوابة الرواية' },
  { action: 'nav:ledger', code: 'Digit4', altCodes: ['Numpad4'], displayKey: '4', label_ar: 'الانتقال إلى السجل' },
  { action: 'nav:settings', code: 'Digit5', altCodes: ['Numpad5'], displayKey: '5', label_ar: 'الانتقال إلى الإعدادات' },
  { action: 'open:manual', code: 'KeyM', displayKey: 'M', label_ar: 'فتح نافذة التسجيل اليدوي' },
  { action: 'action:sync', code: 'KeyS', displayKey: 'S', label_ar: 'تشغيل المزامنة الآن' },
  { action: 'open:themes', code: 'KeyT', displayKey: 'T', label_ar: 'فتح منتقي الثيمات (12)' },
  { action: 'toggle:atlas', code: 'BracketLeft', displayKey: '[', label_ar: 'إظهار / إخفاء أطلس المراتب' },
  { action: 'open:help', keys: ['?', '؟'], displayKey: '?', label_ar: 'عرض قائمة اختصارات لوحة المفاتيح' },
  { action: 'close:overlay', code: 'Escape', displayKey: 'Esc', label_ar: 'إغلاق النافذة أو الدرج المفتوح' },
] as const;

export interface ShortcutKeyEventLike {
  code: string;
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

/**
 * Resolves a desktop keyboard shortcut strictly ignoring held modifiers (Ctrl/Meta/Alt)
 * and matching physical e.code so Arabic & English keyboard layouts work identically.
 */
export function resolveKeyboardShortcut(ev: ShortcutKeyEventLike): ShortcutAction | null {
  if (ev.defaultPrevented) return null;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;

  if (ev.code === 'Escape') return 'close:overlay';
  if (ev.key === '?' || ev.key === '؟') return 'open:help';

  for (const def of DESKTOP_SHORTCUTS) {
    if ((def.code && def.code === ev.code) || def.altCodes?.includes(ev.code)) {
      return def.action;
    }
  }
  return null;
}
