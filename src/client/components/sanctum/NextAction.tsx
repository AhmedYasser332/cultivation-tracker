'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { breakthroughReadiness } from '@/client/store/breakthrough-readiness';
import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';
import type { InventoryItem, UseReceipt } from '@/domain/shop/model';
import { useShopCatalog } from '../shop/use-shop-catalog';
import { translateShopReason } from '../shop/shop-labels';
import { AppDialog } from '../overlays/AppDialog';
import { QuickNovelGate } from './QuickNovelGate';

export function NextAction() {
  const { data, isOffline, pushToast } = useCultivationData();
  const { navigateTo } = useCultivationNavigation();
  const { snapshot, refreshAll, handleUseSuccess, loadError } = useShopCatalog();
  const [selected, select] = useState<InventoryItem | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const { progress, blocked } = breakthroughReadiness(data);
  const ready = progress.canBreakthrough && !!progress.nextRealm && !blocked;
  const item = loadError || !data.inventoryCount ? undefined : snapshot?.inventory.find(entry => entry.useEligible);

  async function activateItem(entry: InventoryItem) {
    if (isOffline || busy) return;
    setBusy(true);
    try {
      const receipt = await apiFetchJson<UseReceipt>('/api/shop/use', {
        method: 'POST', body: { inventoryId: entry.id }, idempotencyIntent: 'shop_use:' + entry.id,
      });
      await handleUseSuccess(receipt, entry);
    } catch (err) {
      pushToast(err instanceof ApiRequestError ? translateShopReason(err.payload.error ?? err.message)
        : 'تعذّر تأكيد التفعيل. راجع المخزن.', 'warning');
      await refreshAll();
    } finally {
      setBusy(false);
      select(null);
    }
  }

  return (
    <div className="space-y-2">
      {ready && <button className="tap-target w-full rounded-2xl bg-(--jade) p-4 text-start font-bold text-(--jade-contrast)"
        onClick={() => navigateTo({ tab: 'world', ritual: true })}>بدء طقس الاختراق · {progress.nextRealm?.name_ar}</button>}
      {item && <button disabled={isOffline || busy} onClick={() => select(item)}
        className="tap-target w-full rounded-xl border border-(--gold-border) bg-(--gold-wash) px-3 text-start text-sm font-bold text-(--gold)">
        تفعيل من المخزن · {item.title}
      </button>}
      {ready || item ? <details>
        <summary className="tap-target cursor-pointer py-2 text-sm font-semibold">بوابة الرواية</summary>
        <QuickNovelGate />
      </details> : <QuickNovelGate />}
      {selected && <AppDialog open title={'تفعيل ' + selected.title} onClose={() => { if (!busy) select(null); }}
        footer={<button className="tap-target rounded-xl bg-(--jade) px-4 text-(--jade-contrast)"
          disabled={isOffline || busy || item?.id !== selected.id} onClick={() => void activateItem(selected)}>
          {busy ? 'جارٍ التفعيل…' : 'استخدام وحدة الآن'}
        </button>}>
        {selected.description}
        {!busy && item?.id !== selected.id && <p role="alert">تغيّر المخزن. راجع العنصر المتاح حالياً.</p>}
      </AppDialog>}
    </div>
  );
}
