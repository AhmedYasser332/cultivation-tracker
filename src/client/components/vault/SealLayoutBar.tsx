'use client';

import type { VaultViewMode } from '@/domain/vault/contracts';
import s from './vault.module.css';

const MODES: Array<{ id: VaultViewMode; label: string; hint: string }> = [
  { id: 'cards', label: 'تفصيلي', hint: 'بطاقات كاملة بالتفاصيل والأسباب' },
  { id: 'grid', label: 'شبكة', hint: 'عمودان متجاوران مع المؤقت والهدف' },
  { id: 'compact', label: 'مضغوط', hint: 'صفوف سريعة لعرض كل الأختام معاً' },
  { id: 'minimal', label: 'مصغّر', hint: 'بلاطات هادئة بالأيام فقط وإجراءات عند الطلب' },
];

export type QuickSortKind = 'longest' | 'pending' | 'alpha';

export function SealLayoutBar({
  viewMode,
  onSelectMode,
  reordering,
  onToggleReorder,
  orderDirty,
  saving,
  onSaveOrder,
  onCancelOrder,
  onQuickSort,
  canReorder,
}: {
  viewMode: VaultViewMode;
  onSelectMode: (mode: VaultViewMode) => void;
  reordering: boolean;
  onToggleReorder: () => void;
  orderDirty: boolean;
  saving: boolean;
  onSaveOrder: () => void;
  onCancelOrder: () => void;
  onQuickSort: (kind: QuickSortKind) => void;
  canReorder: boolean;
}) {
  return (
    <section className={s.panel} aria-label="طريقة عرض وترتيب الأختام">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="نمط العرض">
          <small className="me-1">العرض:</small>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.hint}
              aria-pressed={viewMode === m.id}
              onClick={() => onSelectMode(m.id)}
              className="text-sm"
            >
              {m.label}
            </button>
          ))}
        </div>

        {canReorder && (
          <button
            type="button"
            aria-pressed={reordering}
            onClick={onToggleReorder}
            disabled={saving}
            className="text-sm"
          >
            {reordering ? 'إنهاء الترتيب' : 'تغيير الترتيب'}
          </button>
        )}
      </div>

      {reordering && (
        <div
          className="flex flex-col gap-2.5 rounded-xl border p-3"
          style={{ borderColor: 'var(--jade-border)', background: 'var(--jade-wash)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <small style={{ color: 'var(--ink)' }}>
              <span className={s.dragHint}>اسحب أي ختم لمكانه الجديد أو </span>استخدم أسهم التحريك (▲ / ▼)، ثم اضغط «حفظ الترتيب».
            </small>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={saving || !orderDirty}
                onClick={onSaveOrder}
                className={s.primary + ' text-sm'}
              >
                {saving ? 'جارٍ الحفظ…' : 'حفظ الترتيب'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={onCancelOrder}
                className="text-sm"
              >
                إلغاء
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <small>فرز سريع:</small>
            <button type="button" onClick={() => onQuickSort('longest')} className="text-xs">
              الأطول ثباتاً
            </button>
            <button type="button" onClick={() => onQuickSort('pending')} className="text-xs">
              الأعلى مستحقات
            </button>
            <button type="button" onClick={() => onQuickSort('alpha')} className="text-xs">
              أبجدياً
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
