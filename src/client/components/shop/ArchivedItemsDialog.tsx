'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconClock, IconRefresh } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { formatNumber } from '@/domain/i18n/ar';
import type { ArchivedShopItem, EditResult } from '@/domain/shop/model';
import { CURRENCY_META, formatShortDueAt } from './shop-labels';

interface Props {
  open: boolean;
  items: readonly ArchivedShopItem[];
  pendingByTarget: ReadonlyMap<string, string>;
  isOffline: boolean;
  onClose: () => void;
  onChanged: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}

export function ArchivedItemsDialog({
  open,
  items,
  pendingByTarget,
  isOffline,
  onClose,
  onChanged,
  onError,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleRestore(item: ArchivedShopItem) {
    if (busyId || isOffline) return;
    setBusyId(item.itemId);
    try {
      const res = await apiFetchJson<EditResult>('/api/shop/catalog', {
        method: 'POST',
        body: { op: 'restore', itemId: item.itemId, expectedRev: item.rev },
        idempotencyIntent: `shop_restore:${item.itemId}:${item.rev}`,
      });
      const msg =
        res.state === 'pending' && res.dueAt
          ? `جُدولت استعادة «${item.title}» تحت قفل العهد (24 ساعة — ${formatShortDueAt(res.dueAt)})`
          : `تمت استعادة «${item.title}» إلى كتالوج المتجر`;
      await onChanged(msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر استعادة العنصر');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelRestore(item: ArchivedShopItem) {
    if (busyId || isOffline) return;
    setBusyId(item.itemId);
    try {
      await apiFetchJson<EditResult>('/api/shop/catalog', {
        method: 'POST',
        body: { op: 'cancel', itemId: item.itemId, expectedRev: item.rev },
        idempotencyIntent: `shop_cancel_restore:${item.itemId}:${item.rev}`,
      });
      await onChanged(`تم إلغاء طلب استعادة «${item.title}»`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر إلغاء طلب الاستعادة');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppDialog
      open={open}
      onClose={() => {
        if (!busyId) onClose();
      }}
      title={`العناصر المحذوفة من المتجر (${items.length})`}
      maxWidth={560}
    >
      <div className="space-y-3 text-xs">
        <p className="m-0 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
          الحذف يُخفي العنصر من كتالوج المتجر مع الحفاظ على سجل مشترياتك وما تملكه في المخزن. يمكنك استعادة أي عنصر
          هنا (وتخضع الاستعادة لتهدئة 24 ساعة عند تفعيل قفل العهد).
        </p>

        {items.length === 0 ? (
          <p className="m-0 rounded-xl border p-4 text-center" style={{ borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}>
            لا توجد عناصر محذوفة حالياً.
          </p>
        ) : (
          <ul className="m-0 max-h-[55vh] list-none space-y-2 overflow-y-auto p-0">
            {items.map((item) => {
              const currency = CURRENCY_META[item.currency];
              const pendingDueAt = pendingByTarget.get(item.itemId) ?? null;
              const isBusy = busyId === item.itemId;
              return (
                <li
                  key={item.itemId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
                  style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold" style={{ color: 'var(--ink)' }}>
                      {item.title}
                    </div>
                    <div className="tabular flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                      {item.price !== null ? (
                        <span style={{ color: currency.colorVar }}>
                          <bdi dir="ltr">{formatNumber(item.price)}</bdi> {currency.shortAr}
                        </span>
                      ) : null}
                      <span>حُذف في {formatShortDueAt(item.archivedAt)}</span>
                      {pendingDueAt ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold"
                          style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                        >
                          <IconClock size={10} />
                          استعادة مجدولة ({formatShortDueAt(pendingDueAt)})
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {pendingDueAt ? (
                    <button
                      type="button"
                      disabled={isBusy || isOffline}
                      onClick={() => void handleCancelRestore(item)}
                      className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
                    >
                      {isBusy ? 'جارٍ الإلغاء...' : 'إلغاء الاستعادة'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || isOffline}
                      onClick={() => void handleRestore(item)}
                      className="ct-surface-btn tap-target inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold disabled:opacity-45"
                    >
                      <IconRefresh size={13} />
                      <span>{isBusy ? 'جارٍ الاستعادة...' : 'استعادة'}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppDialog>
  );
}
