'use client';

import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationUi } from '@/client/store/cultivation-provider';
import { DESKTOP_SHORTCUTS } from '@/domain/shortcuts';

export function ShortcutsHelpModal() {
  const { overlay, setOverlay } = useCultivationUi();
  if (overlay !== 'shortcuts') return null;

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="اختصارات لوحة المفاتيح"
      subtitle="استخدم الأرقام 1 إلى 6 من الصف العلوي أو لوحة الأرقام. تعمل الاختصارات بالعربية والإنجليزية خارج حقول الكتابة."
      maxWidth={480}
    >
      <ul
        className="m-0 list-none divide-y p-0"
        style={{ ['--tw-divide-color' as string]: 'var(--hairline)' }}
      >
        {DESKTOP_SHORTCUTS.map((sc) => (
          <li key={sc.action} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span style={{ color: 'var(--ink)' }}>{sc.label_ar}</span>
            <kbd
              dir="ltr"
              className="tabular rounded-lg border px-2.5 py-1 text-xs font-bold"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--jade)',
              }}
            >
              <bdi dir="ltr">{sc.displayKey}</bdi>
            </kbd>
          </li>
        ))}
      </ul>
    </AppDialog>
  );
}
