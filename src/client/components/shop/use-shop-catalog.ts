'use client';

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';
import { shopCategoryId } from '@/client/store/navigation';
import type { BootstrapSnapshot } from '@/client/types/bootstrap';
import { matchesArabicQuery } from '@/domain/i18n/ar';
import { INNER_WORLD_LANDMARKS } from '@/domain/inner-world';
import type { InventoryItem, ItemQuote, Receipt, ShopCategoryId, ShopSnapshot, UseReceipt } from '@/domain/shop/model';
import { realmGap } from '@/domain/shop/quote';
import { formatShortDueAt } from './shop-labels';

function revision(data: BootstrapSnapshot | null) {
  const account = data?.accountState;
  return [data?.shopRevision, data?.effectsRevision, data?.settingsVersion, data?.inventoryCount,
    account?.current_realm_rank, account?.stone_balance, account?.world_essence, data?.availableContribution,
    data?.todayIso].join(':');
}

function useCoordinator() {
  const { data, isOffline, refreshBootstrap, playFeedbackSound, emitStageEvent, pushToast } = useCultivationData();
  const { visitedTabs } = useCultivationNavigation();
  const enabled = !isOffline && (visitedTabs.has('shop') || !!data?.inventoryCount);
  const key = revision(data);
  const [snapshot, setSnapshot] = useState<ShopSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const generation = useRef(0);
  const requested = useRef<string | null>(null);
  const latest = useRef(-1);

  const request = useCallback(async (version: string, minimum = 0) => {
    requested.current = version;
    const ticket = ++generation.current;
    try {
      const snap = await apiFetchJson<ShopSnapshot>('/api/shop/catalog');
      if (generation.current !== ticket) return null;
      if (snap.revision < Math.max(minimum, latest.current)) throw new Error('الإصدار المستلم قديم، أعد تحديث المتجر.');
      latest.current = snap.revision;
      setLoadError(null);
      setSnapshot(snap);
      return snap;
    } catch (err) {
      if (generation.current === ticket) {
        requested.current = null;
        setLoadError(err instanceof Error ? err.message : 'تعذر تحميل كتالوج المتجر');
      }
      return null;
    } finally {
      if (generation.current === ticket) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      generation.current++;
      requested.current = null;
    } else if (requested.current !== key) void request(key, data?.shopRevision);
  }, [enabled, key, request, data?.shopRevision]);

  const minimum = data?.shopRevision;
  return useMemo(() => {
    async function refreshCatalog() {
      const fresh = await refreshBootstrap(true);
      if (!fresh) return null;
      return request(revision(fresh), fresh.shopRevision);
    }

    async function refreshAll() { await refreshCatalog(); }

    async function handleUseSuccess(receipt: UseReceipt, item: InventoryItem) {
      playFeedbackSound();
      emitStageEvent('pill', {
        titleAr: item.title,
        subtitleAr: item.effectSpec.real_world_treat ?? 'تم تفعيل العنصر من المخزن بنجاح',
        deltas: {
          qi: receipt.delta.qi,
          stones: 0,
          essence: receipt.delta.essence,
          contribution: receipt.delta.contribution,
        },
      });
      pushToast(`تم تفعيل «${item.title}» بنجاح`, 'success');
      await refreshAll();
    }

    return { snapshot, loading: loading && enabled, loadError, loadCatalog: () => request(key, minimum), refreshAll,
      refreshCatalog, handleUseSuccess };
  }, [refreshBootstrap, request, playFeedbackSound, emitStageEvent, pushToast, snapshot, loading, enabled, loadError, key, minimum]);
}

const CatalogContext = createContext<ReturnType<typeof useCoordinator> | null>(null);

export function ShopCatalogProvider({ children }: { children: ReactNode }) {
  const value = useCoordinator();
  return createElement(CatalogContext.Provider, { value }, children);
}

export function useShopCatalog() {
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error('Missing ShopCatalogProvider');
  return catalog;
}

export function useCatalogControls() {
  const { data, isOffline, pushToast, playFeedbackSound, emitStageEvent } = useCultivationData();
  const { destination } = useCultivationNavigation();
  const { snapshot, refreshAll, refreshCatalog } = useShopCatalog();
  const [activeCategory, setActiveCategory] = useState<ShopCategoryId>(2);
  const [query, setQuery] = useState('');
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [busyLock, setBusyLock] = useState(false);
  const [buyQuote, setBuyQuote] = useState<ItemQuote | null>(null);
  const [lastJump, remember] = useState<typeof destination | null>(null);
  if (lastJump !== destination && (destination.shopSubTab === 'catalog' || destination.shopCategory)) {
    remember(destination);
    setActiveCategory(shopCategoryId(destination.shopCategory) ?? 2);
    setQuery('');
    setOnlyEligible(false);
  }

  const items = useMemo(() => snapshot?.items ?? [], [snapshot]);
  const pendingByTarget = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of snapshot?.pending ?? []) map.set(p.target, p.dueAt);
    return map;
  }, [snapshot]);

  const pendingCreates = useMemo(
    () => (snapshot?.pending ?? []).filter((p) => p.baseRev === 0 && p.target !== 'lock'),
    [snapshot]
  );

  const countsByCategory = useMemo(() => {
    const counts: Record<ShopCategoryId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const item of items) counts[item.category] = (counts[item.category] ?? 0) + 1;
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim();
    return items.filter((item) => {
      if (!q && item.category !== activeCategory) return false;
      if (q && !matchesArabicQuery(`${item.version.title} ${item.version.description} ${item.version.effect_spec.real_world_treat ?? ''}`, q)) {
        return false;
      }
      if (onlyEligible && ((!item.eligible && !item.storeEligible) || isOffline)) return false;
      return true;
    });
  }, [items, activeCategory, query, onlyEligible, isOffline]);

  const gapQi = useMemo(() => {
    if (!data || data.realms.length !== 39) return null;
    try {
      return realmGap(
        data.realms.map((r) => r.base_qi_threshold),
        data.accountState.current_realm_rank,
        data.settings.progression.realm_pacing_scale
      ).gap;
    } catch {
      return null;
    }
  }, [data]);

  const landmarkLevels = useMemo(
    () => INNER_WORLD_LANDMARKS.map((l) => data?.innerWorld?.landmarks[l.id] ?? 0),
    [data]
  );


  async function handleBuySuccess(receipt: Receipt, quote: ItemQuote) {
    playFeedbackSound();
    const stored = receipt.deliveryMode === 'inventory';
    emitStageEvent('pill', {
      titleAr: quote.version.title,
      subtitleAr: stored
        ? 'تم الحفظ في المخزن — فعّله وقتما تشاء'
        : quote.version.effect_spec.real_world_treat ?? 'تم تنفيذ أثر العنصر بنجاح',
      deltas: {
        qi: receipt.delta.qi,
        stones: receipt.delta.stones,
        essence: receipt.delta.essence,
        contribution: receipt.delta.contribution,
      },
    });
    pushToast(
      stored ? `تم تخزين «${quote.version.title}» في المخزن` : `تم شراء وتفعيل «${quote.version.title}» بنجاح`,
      'success'
    );
    await refreshAll();
  }


  async function handleStaleRefresh(itemId: string) {
    const fresh = await refreshCatalog();
    const updated = fresh?.items.find(i => i.itemId === itemId);
    if (!updated) {
      pushToast('تعذر تحديث هذا العرض. افتح المتجر مجدداً لمراجعة التوفر.', 'warning');
      setBuyQuote(null);
    } else setBuyQuote(updated);
  }

  async function handleToggleLock() {
    if (!snapshot || busyLock || isOffline) return;
    setBusyLock(true);
    try {
      const res = await apiFetchJson<{ state: string; dueAt: string | null }>('/api/shop/catalog', {
        method: 'POST',
        body: {
          op: 'lock',
          enabled: !snapshot.locked,
          expectedRev: snapshot.lockRevision ?? 1,
        },
        idempotencyIntent: `shop_lock:${!snapshot.locked}:${snapshot.lockRevision ?? 1}`,
      });
      pushToast(
        res.state === 'pending' && res.dueAt
          ? `فك قفل العهد يدخل فترة تهدئة 24 ساعة (${formatShortDueAt(res.dueAt)})`
          : !snapshot.locked
            ? 'تم تفعيل قفل العهد (24 ساعة تهدئة على أي تخفيف)'
            : 'تم فك قفل العهد',
        'info'
      );
      await refreshAll();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تعديل قفل العهد', 'danger');
      if (err instanceof ApiRequestError && err.payload.ambiguous) await refreshAll();
    } finally {
      setBusyLock(false);
    }
  }

  async function handleCancelPendingLock() {
    if (!snapshot || busyLock || isOffline) return;
    setBusyLock(true);
    try {
      await apiFetchJson('/api/shop/catalog', {
        method: 'POST',
        body: { op: 'cancel', itemId: 'lock', expectedRev: snapshot.lockRevision ?? 1 },
        idempotencyIntent: `shop_cancel_lock:${snapshot.lockRevision ?? 1}`,
      });
      pushToast('تم إلغاء طلب فك قفل العهد', 'info');
      await refreshAll();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إلغاء طلب فك القفل', 'danger');
      if (err instanceof ApiRequestError && err.payload.ambiguous) await refreshAll();
    } finally {
      setBusyLock(false);
    }
  }

  async function handleCancelPendingCreate(targetId: string) {
    if (busyLock || isOffline) return;
    setBusyLock(true);
    try {
      await apiFetchJson('/api/shop/catalog', {
        method: 'POST',
        body: { op: 'cancel', itemId: targetId, expectedRev: 0 },
        idempotencyIntent: `shop_cancel_create:${targetId}`,
      });
      pushToast('تم إلغاء إنشاء المكافأة المخصصة المعلّقة', 'info');
      await refreshAll();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إلغاء الإنشاء المعلّق', 'danger');
      if (err instanceof ApiRequestError && err.payload.ambiguous) await refreshAll();
    } finally {
      setBusyLock(false);
    }
  }


  return { activeCategory, setActiveCategory, query, setQuery, onlyEligible, setOnlyEligible,
    buyQuote, setBuyQuote, busyLock, pendingByTarget, pendingCreates, countsByCategory, filteredItems,
    gapQi, landmarkLevels, handleBuySuccess, handleStaleRefresh, handleToggleLock, handleCancelPendingLock,
    handleCancelPendingCreate };
}
