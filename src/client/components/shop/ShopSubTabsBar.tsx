'use client';

import { IconSparkles, IconTrash } from '@/client/components/icons';

interface Props {
  shopSubTab: 'catalog' | 'inventory';
  onChangeSubTab: (tab: 'catalog' | 'inventory') => void;
  inventoryCount: number;
  activeEffectsCount: number;
  archivedCount: number;
  onOpenArchived: () => void;
}

export function ShopSubTabsBar({
  shopSubTab,
  onChangeSubTab,
  inventoryCount,
  activeEffectsCount,
  archivedCount,
  onOpenArchived,
}: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        className="inline-flex flex-wrap gap-1.5 rounded-2xl border p-1"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
        role="tablist"
        aria-label="عرض المتجر والمخزن"
      >
        <button
          type="button"
          role="tab"
          aria-selected={shopSubTab === 'catalog'}
          onClick={() => onChangeSubTab('catalog')}
          className="tap-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
          style={{
            background: shopSubTab === 'catalog' ? 'var(--jade)' : 'transparent',
            color: shopSubTab === 'catalog' ? 'var(--jade-contrast)' : 'var(--ink-soft)',
          }}
        >
          <span>كتالوج المتجر</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={shopSubTab === 'inventory'}
          onClick={() => onChangeSubTab('inventory')}
          className="tap-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
          style={{
            background: shopSubTab === 'inventory' ? 'var(--jade)' : 'transparent',
            color: shopSubTab === 'inventory' ? 'var(--jade-contrast)' : 'var(--ink-soft)',
          }}
        >
          <IconSparkles size={14} />
          <span>المخزن والتأثيرات</span>
          <span
            className="tabular rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
            style={{
              background: shopSubTab === 'inventory' ? 'rgba(255,255,255,0.22)' : 'var(--gold-wash)',
              color: shopSubTab === 'inventory' ? 'inherit' : 'var(--gold)',
            }}
          >
            <bdi dir="ltr">{inventoryCount}</bdi>
          </span>
          {activeEffectsCount > 0 ? (
            <span
              className="tabular rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
              style={{
                background: shopSubTab === 'inventory' ? 'rgba(255,255,255,0.22)' : 'var(--jade-wash)',
                color: shopSubTab === 'inventory' ? 'inherit' : 'var(--jade)',
              }}
            >
              <bdi dir="ltr">{activeEffectsCount}</bdi> مفعّل
            </span>
          ) : null}
        </button>
      </div>

      {archivedCount > 0 ? (
        <button
          type="button"
          onClick={onOpenArchived}
          className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
        >
          <IconTrash size={14} />
          <span>العناصر المحذوفة (<bdi dir="ltr" className="tabular">{archivedCount}</bdi>)</span>
        </button>
      ) : null}
    </div>
  );
}
