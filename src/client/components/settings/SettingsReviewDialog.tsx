import { AppDialog } from '../overlays/AppDialog';
import { SETTINGS_SECTIONS } from './settings-nav-config';
import type { reviewChanges } from './settings-review';

function display(value: unknown) {
  if (typeof value === 'boolean') return value ? 'مفعّل' : 'معطّل';
  if (value == null) return 'افتراضي';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function SettingsReviewDialog({ changes, finalize, disabled, onClose, onSave }: {
  changes: ReturnType<typeof reviewChanges>;
  finalize: boolean;
  disabled: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <AppDialog open title="مراجعة التغييرات" onClose={onClose} footer={<>
      <button className="ct-surface-btn tap-target rounded-xl border px-3" onClick={onClose}>العودة للتعديل</button>
      <button className="tap-target rounded-xl bg-(--jade) px-4 text-(--jade-contrast)" disabled={disabled} onClick={onSave}>
        {finalize ? 'اعتماد التهيئة الأولى' : 'تأكيد الحفظ'}
      </button>
    </>}>
      {finalize && <p>سيتم إغلاق التهيئة الأولى للبوابة.</p>}
      {disabled && <p role="alert">تعذّر الحفظ الآن. عُد لمراجعة الاتصال وإصدار الإعدادات.</p>}
      <p className="text-xs text-(--ink-muted)">القيمة القديمة ← القيمة الجديدة</p>
      {changes.map(change => (
        <div key={change.path} className="space-y-1 border-b border-(--hairline) py-3 text-sm">
          <strong>{SETTINGS_SECTIONS.find(sec => sec.key === change.section)?.navLabelAr}</strong>
          <span className={change.delayed ? 'text-(--gold)' : 'text-(--jade)'}>
            {change.delayed ? ' · فترة تهدئة 24 ساعة' : ' · فوراً'}
          </span>
          <div className="text-xs text-(--ink-muted)"><bdi dir="ltr">{change.path}</bdi></div>
          <div><bdi dir="ltr">{display(change.before)}</bdi> ← <bdi dir="ltr">{display(change.after)}</bdi></div>
        </div>
      ))}
    </AppDialog>
  );
}
