'use client';

import { IconLock, IconPlus, IconSearch, IconUnlock, IconX } from '@/client/components/icons';
import { SHOP_CATEGORIES } from '@/domain/shop/catalog';
import type { ShopCategoryId } from '@/domain/shop/model';
import { formatShortDueAt } from './shop-labels';

const shortNames = ['الفصول', 'الإكسير', 'الحماية', 'العالم الداخلي', 'الطائفة', 'مكافآتي'];

interface Props {
  archivedCount: number;
  onOpenArchived: () => void;
  activeCategory: ShopCategoryId;
  onCategoryChange: (cat: ShopCategoryId) => void;
  countsByCategory: Record<ShopCategoryId, number>;
  query: string;
  onQueryChange: (val: string) => void;
  onlyEligible: boolean;
  onToggleOnlyEligible: () => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  onCreateCustom: () => void;
  shopLocked: boolean;
  pendingLockDueAt: string | null;
  onToggleLock: () => void;
  onCancelPendingLock: () => void;
  busyLock: boolean;
  isOffline: boolean;
}

export function CatalogFilters({
  activeCategory, archivedCount, onOpenArchived,
  onCategoryChange,
  countsByCategory,
  query,
  onQueryChange,
  onlyEligible,
  onToggleOnlyEligible,
  onResetFilters,
  hasActiveFilters,
  onCreateCustom,
  shopLocked,
  pendingLockDueAt,
  onToggleLock,
  onCancelPendingLock,
  busyLock,
  isOffline,
}: Props) {
  return (
    <section aria-label="تصفية المتجر والأقسام" className="space-y-3">
      {/* 6 Wrapped Category Pills (never hidden behind horizontal overflow) */}
      <div className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap sm:gap-2" role="tablist" aria-label="أقسام المتجر">
        {SHOP_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.id;
          const count = countsByCategory[cat.id] ?? 0;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-label={cat.title}
              aria-selected={active}
              data-active={active ? 'true' : undefined}
              onClick={() => onCategoryChange(cat.id)}
              className="ct-chip-btn tap-target inline-flex items-center justify-between gap-1 rounded-xl border px-2 py-1 text-xs font-semibold"
            >
              <span className="sm:hidden">{shortNames[cat.id - 1]}</span>
              <span className="hidden sm:inline">{cat.title}</span>
              <span
                className="tabular rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: active ? 'rgba(255,255,255,0.18)' : 'var(--surface)',
                  color: active ? 'inherit' : 'var(--ink-muted)',
                }}
              >
                <bdi dir="ltr">{count}</bdi>
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Eligibility + Covenant Lock + Create Custom */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:flex-1">
          <IconSearch
            size={16}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 opacity-60"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="البحث في جميع الأقسام"
            aria-label="البحث في المتجر"
            className="tap-target w-full rounded-xl border pe-3 ps-9 text-sm"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <button
          type="button"
          aria-pressed={onlyEligible}
          onClick={onToggleOnlyEligible}
          className="tap-target rounded-xl border px-3 py-2 text-xs font-semibold"
          style={{
            background: onlyEligible ? 'var(--jade-wash)' : 'var(--surface-lift)',
            borderColor: onlyEligible ? 'var(--jade-border)' : 'var(--hairline-strong)',
            color: onlyEligible ? 'var(--jade)' : 'var(--ink)',
          }}
        >
          متاح للشراء الآن
        </button>

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="ct-surface-btn tap-target inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold"
          >
            <IconX size={14} />
            <span>إعادة ضبط</span>
          </button>
        ) : null}

        {query.trim() && <span className="text-xs text-(--ink-muted)">البحث في جميع الأقسام</span>}
        <details className="max-w-full text-xs">
          <summary className="ct-surface-btn tap-target cursor-pointer rounded-xl border px-2 py-3 font-bold">إدارة المتجر</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {!!archivedCount && <button className="ct-surface-btn tap-target rounded-xl border px-3" onClick={onOpenArchived}>
              العناصر المحذوفة ({archivedCount})
            </button>}
        <button
          type="button"
          disabled={isOffline}
          onClick={onCreateCustom}
          className="tap-target inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-45"
          style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
        >
          <IconPlus size={15} />
          <span>مكافأة مخصصة</span>
        </button>

        <button
          type="button"
          disabled={isOffline || busyLock}
          onClick={onToggleLock}
          aria-pressed={shopLocked}
          className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-45"
          style={{
            background: shopLocked ? 'var(--gold-wash)' : 'var(--surface-lift)',
            borderColor: shopLocked ? 'var(--gold-border)' : 'var(--hairline-strong)',
            color: shopLocked ? 'var(--gold)' : 'var(--ink-soft)',
          }}
          title="عند تفعيل قفل العهد، أي تخفيف لأسعار أو حدود المتجر ينتظر 24 ساعة تهدئة قبل تطبيقه"
        >
          {shopLocked ? <IconLock size={14} /> : <IconUnlock size={14} />}
          <span>{shopLocked ? 'قفل العهد مفعّل (24س)' : 'تفعيل قفل العهد (24س)'}</span>
        </button>
          </div>
        </details>
      </div>

      {pendingLockDueAt ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
          style={{
            background: 'var(--gold-wash)',
            borderColor: 'var(--gold-border)',
            color: 'var(--ink)',
          }}
        >
          <span>
            طلب فك <strong>قفل العهد</strong> في فترة التهدئة — يُفعّل في{' '}
            <strong className="tabular">{formatShortDueAt(pendingLockDueAt)}</strong>
          </span>
          <button
            type="button"
            disabled={isOffline || busyLock}
            onClick={onCancelPendingLock}
            className="ct-surface-btn tap-target rounded-lg border px-2.5 py-1 text-xs font-semibold"
          >
            إلغاء فك القفل
          </button>
        </div>
      ) : null}
    </section>
  );
}
