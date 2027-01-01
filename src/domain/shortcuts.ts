export const APP_TABS = [
  { id: 'sanctum', label: 'المحراب' },
  { id: 'world', label: 'العالم' },
  { id: 'sect', label: 'الطائفة' },
  { id: 'shop', label: 'المتجر' },
  { id: 'ledger', label: 'السجل' },
  { id: 'settings', label: 'الإعدادات' },
] as const;

type AppTab = (typeof APP_TABS)[number]['id'];

export type ShortcutAction =
  | `nav:${AppTab}`
  | 'toggle:palette'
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
  { action: 'toggle:palette', displayKey: 'Ctrl+K / ⌘K', label_ar: 'فتح وإغلاق لوحة الأوامر' },
  ...APP_TABS.map<ShortcutDefinition>(({ id, label }, index) => ({
    action: `nav:${id}`,
    code: `Digit${index + 1}`,
    altCodes: [`Numpad${index + 1}`],
    displayKey: String(index + 1),
    label_ar: `الانتقال إلى ${label}`,
  })),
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
  shiftKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented: boolean;
}

/**
 * Resolves a desktop keyboard shortcut except for the palette chord, ignoring modifiers (Ctrl/Meta/Alt)
 * and matching physical e.code so Arabic & English keyboard layouts work identically.
 */
export function resolveKeyboardShortcut(ev: ShortcutKeyEventLike): ShortcutAction | null {
  if (ev.defaultPrevented || ev.repeat || ev.isComposing) return null;
  if (ev.code === 'KeyK' && !ev.shiftKey && !ev.altKey && (ev.ctrlKey || ev.metaKey)) return 'toggle:palette';
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;

  if (ev.code === 'Escape') return 'close:overlay';
  if (ev.key === '?' || ev.key === '؟') return 'open:help';

  if (ev.shiftKey) return null;
  for (const def of DESKTOP_SHORTCUTS) {
    if ((def.code && def.code === ev.code) || def.altCodes?.includes(ev.code)) {
      return def.action;
    }
  }
  return null;
}
