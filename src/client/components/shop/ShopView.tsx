'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { unlockChapter } from '@/client/api/unlock-chapter';
import { IconBook, IconPlus, IconUnlock } from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import { matchesArabicQuery } from '@/domain/i18n/ar';
import { INNER_WORLD_LANDMARKS } from '@/domain/inner-world';
import type { InventoryItem, ItemQuote, Receipt, ShopCategoryId, ShopSnapshot, UseReceipt } from '@/domain/shop/model';
import { realmGap } from '@/domain/shop/quote';
import { ArchivedItemsDialog } from './ArchivedItemsDialog';
import { AuraWardrobe } from './AuraWardrobe';
import { CatalogFilters } from './CatalogFilters';
import { EffectComposerDialog } from './EffectComposerDialog';
import { PurchaseSheet } from './PurchaseSheet';
import { ShopBalancesHeader } from './ShopBalancesHeader';
import { ShopInventoryView } from './ShopInventoryView';
import { ShopItemCard } from './ShopItemCard';
import { ShopSubTabsBar } from './ShopSubTabsBar';
import { formatShortDueAt } from './shop-labels';

export function ShopView() {
  const {
    data,
    isOffline,
    shopSubTab,
    setShopSubTab,
    refreshBootstrap,
    pushToast,
    playFeedbackSound,
    emitStageEvent,
  } = useCultivation();

  const [snapshot, setSnapshot] = useState<ShopSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<ShopCategoryId>(2);
  const [query, setQuery] = useState('');
  const [onlyEligible, setOnlyEligible] = useState(false);

  const [buyQuote, setBuyQuote] = useState<ItemQuote | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [editorState, setEditorState] = useState<{ open: boolean; quote: ItemQuote | null }>({
    open: false,
    quote: null,
  });
  const [busyLock, setBusyLock] = useState(false);
  const [chapterInput, setChapterInput] = useState('');
  const [unlockingChapter, setUnlockingChapter] = useState(false);
  const suppressNextEffectRef = useRef(false);
  const suppressResetTimerRef = useRef<number | null>(null);
  const hasSnapshotRef = useRef(false);

  useEffect(() => {
    return () => {
      if (suppressResetTimerRef.current !== null) {
        window.clearTimeout(suppressResetTimerRef.current);
      }
    };
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const snap = await apiFetchJson<ShopSnapshot>('/api/shop/catalog');
      hasSnapshotRef.current = true;
      setLoadError(null);
      setSnapshot(snap);
      return snap;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تحميل كتالوج المتجر');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasSnapshotRef.current && suppressNextEffectRef.current) {
      suppressNextEffectRef.current = false;
      return;
    }
    let active = true;
    apiFetchJson<ShopSnapshot>('/api/shop/catalog')
      .then((snap) => {
        if (!active) return;
        hasSnapshotRef.current = true;
        setLoadError(null);
        setSnapshot(snap);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'تعذر تحميل كتالوج المتجر');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [data?.shopRevision, data?.effectsRevision, data?.settingsVersion]);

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

  if (!data) return null;

  const { accountState, novelGateQuickState, settingsVersion, settings } = data;
  const availableContribution =
    data.availableContribution ?? Math.max(0, accountState.sect_contribution - (accountState.sect_committed ?? 0));
  const debtStatus = novelGateQuickState.debtStatus;
  const canDirectUnlock =
    !isOffline &&
    (accountState.credit_balance >= 1 ||
      accountState.stone_balance >= novelGateQuickState.singleChapterCost ||
      Boolean(debtStatus?.canBorrowNextChapter));

  async function refreshAll() {
    suppressNextEffectRef.current = true;
    if (suppressResetTimerRef.current !== null) {
      window.clearTimeout(suppressResetTimerRef.current);
    }
    suppressResetTimerRef.current = window.setTimeout(() => {
      suppressNextEffectRef.current = false;
      suppressResetTimerRef.current = null;
    }, 1500);
    await Promise.all([refreshBootstrap(true), loadCatalog()]);
  }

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

  async function handleStaleRefresh(itemId: string) {
    const fresh = await loadCatalog();
    const updated = fresh?.items.find((i) => i.itemId === itemId) ?? null;
    if (updated) setBuyQuote(updated);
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
    } finally {
      setBusyLock(false);
    }
  }

  async function handleDirectUnlock(chapterNum: number) {
    if (unlockingChapter || !canDirectUnlock || !Number.isInteger(chapterNum) || chapterNum < 1) return;
    setUnlockingChapter(true);
    try {
      const res = await unlockChapter(novelGateQuickState.novelSlug, chapterNum);
      if (res.alreadyUnlocked) pushToast('هذا الفصل مفتوح بالفعل', 'info');
      else {
        playFeedbackSound();
        emitStageEvent('pill', { titleAr: `فُتح الفصل #${chapterNum}` });
      }
      setChapterInput('');
      await refreshAll();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        pushToast(err.message, 'danger');
      }
    } finally {
      setUnlockingChapter(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. VERY TOP: Four Large Tabular Resource Balances */}
      <ShopBalancesHeader
        stoneBalance={accountState.stone_balance}
        availableContribution={availableContribution}
        lifetimeContribution={accountState.sect_contribution}
        worldEssence={accountState.world_essence}
        creditBalance={accountState.credit_balance}
        nextLockedChapter={novelGateQuickState.nextLockedChapter}
        debtStatus={debtStatus}
      />

      {/* 1b. Shop Sub-Tabs: Catalog vs Personal Inventory (المخزن) + Archived Items */}
      <ShopSubTabsBar
        shopSubTab={shopSubTab}
        onChangeSubTab={setShopSubTab}
        inventoryCount={snapshot?.inventory.length ?? data.inventoryCount ?? 0}
        activeEffectsCount={snapshot?.activeEffects.length ?? data.activeShopEffects?.length ?? 0}
        archivedCount={snapshot?.archivedItems.length ?? 0}
        onOpenArchived={() => setArchivedOpen(true)}
      />

      {shopSubTab === 'inventory' ? (
        loading && !snapshot ? (
          <div
            className="rounded-2xl border p-8 text-center text-sm"
            style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
          >
            جارٍ تحميل مقتنيات المخزن والتأثيرات المفعّلة…
          </div>
        ) : loadError && !snapshot ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 text-sm"
            style={{ background: 'var(--crimson-wash)', borderColor: 'var(--crimson-border)', color: 'var(--ink)' }}
          >
            <span>{loadError}</span>
            <button type="button" onClick={() => void loadCatalog()} className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-bold">
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <ShopInventoryView
            inventory={snapshot?.inventory ?? []}
            activeEffects={snapshot?.activeEffects ?? data.activeShopEffects ?? []}
            isOffline={isOffline}
            onUseSuccess={handleUseSuccess}
            onStaleRefresh={async () => {
              await Promise.all([loadCatalog(), refreshBootstrap()]);
            }}
            onGoToCatalog={() => setShopSubTab('catalog')}
            onError={(msg) => pushToast(msg, 'danger')}
          />
        )
      ) : (
      <>
      {/* 2. Wrapped 6 Category Pills + Search + Eligibility + Covenant Lock */}
      <CatalogFilters
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        countsByCategory={countsByCategory}
        query={query}
        onQueryChange={setQuery}
        onlyEligible={onlyEligible}
        onToggleOnlyEligible={() => setOnlyEligible((v) => !v)}
        onResetFilters={() => {
          setQuery('');
          setOnlyEligible(false);
        }}
        hasActiveFilters={Boolean(query.trim() || onlyEligible)}
        onCreateCustom={() => setEditorState({ open: true, quote: null })}
        shopLocked={snapshot?.locked ?? Boolean(accountState.shop_locked)}
        pendingLockDueAt={pendingByTarget.get('lock') ?? null}
        onToggleLock={() => void handleToggleLock()}
        onCancelPendingLock={() => void handleCancelPendingLock()}
        busyLock={busyLock}
        isOffline={isOffline}
      />

      {/* 2b. Pending Custom Item Creations (under 24h Covenant Lock) */}
      {pendingCreates.length > 0 ? (
        <section
          aria-label="مكافآت مخصصة معلّقة تحت قفل العهد"
          className="space-y-2 rounded-2xl border p-3.5 text-xs"
          style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)', color: 'var(--ink)' }}
        >
          <div className="font-bold">مكافآت مخصصة في فترة تهدئة 24 ساعة قبل الإتاحة:</div>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {pendingCreates.map((p) => (
              <li key={p.target} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  عنصر جديد (<bdi dir="ltr" className="tabular font-semibold">{p.target.slice(0, 12)}</bdi>) — يُتاح في{' '}
                  <strong className="tabular">{formatShortDueAt(p.dueAt)}</strong>
                </span>
                <button
                  type="button"
                  disabled={busyLock || isOffline}
                  onClick={() => void handleCancelPendingCreate(p.target)}
                  className="ct-surface-btn tap-target rounded-lg border px-2.5 py-1 text-xs font-semibold"
                >
                  إلغاء الإنشاء
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* 3. Catalog Grid */}
      {loading && !snapshot ? (
        <div
          className="rounded-2xl border p-8 text-center text-sm"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          جارٍ تحميل كنوز المتجر وحساب التسعير الحي…
        </div>
      ) : loadError && !snapshot ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 text-sm"
          style={{ background: 'var(--crimson-wash)', borderColor: 'var(--crimson-border)', color: 'var(--ink)' }}
        >
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadCatalog()} className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-bold">
            إعادة المحاولة
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          className="space-y-3 rounded-2xl border p-8 text-center"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
        >
          <p className="m-0 text-sm" style={{ color: 'var(--ink-muted)' }}>
            {activeCategory === 6 && !query.trim() && !onlyEligible
              ? 'لم تُضف مكافآت مخصصة بعد — أنشئ مكافأتك الأولى بتأثيرات حقيقية أو مكافأة واقعية.'
              : 'لا توجد عناصر مطابقة للبحث أو التصفية الحالية.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {(query.trim() || onlyEligible) ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setOnlyEligible(false);
                }}
                className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-semibold"
              >
                إعادة ضبط التصفية
              </button>
            ) : null}
            {activeCategory === 6 ? (
              <button
                type="button"
                disabled={isOffline}
                onClick={() => setEditorState({ open: true, quote: null })}
                className="tap-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                <IconPlus size={14} />
                <span>إنشاء مكافأة مخصصة</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <section aria-label="بطاقات المتجر" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((quote) => {
            const auraEff = quote.resolved.find((e) => e.kind === 'unlock_3d_aura');
            const isEquippedAura = Boolean(auraEff && snapshot?.equipped === auraEff.code);
            return (
              <ShopItemCard
                key={quote.itemId}
                quote={quote}
                isEquippedAura={isEquippedAura}
                pendingDueAt={pendingByTarget.get(quote.itemId) ?? null}
                isOffline={isOffline}
                onBuy={(q) => setBuyQuote(q)}
                onEdit={(q) => setEditorState({ open: true, quote: q })}
              />
            );
          })}
        </section>
      )}

      {/* 4. Category 1 Quick Direct Chapter Unlock */}
      {activeCategory === 1 && !query.trim() ? (
        <section
          className="rounded-2xl border p-4 sm:p-5"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
        >
          <div className="flex items-center gap-2">
            <IconBook size={18} style={{ color: 'var(--jade)' }} />
            <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
              فتح فصل محدد مباشرة
            </h3>
          </div>
          <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
            الفصل المغلق التالي <strong className="tabular">#{novelGateQuickState.nextLockedChapter}</strong> — يُخصم من
            رصيد الفصول أولاً ثم <strong className="tabular">{novelGateQuickState.singleChapterCost}</strong> حجر روحي.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canDirectUnlock || unlockingChapter}
              onClick={() => void handleDirectUnlock(novelGateQuickState.nextLockedChapter)}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              <IconUnlock size={15} />
              <span>فتح الفصل #{novelGateQuickState.nextLockedChapter}</span>
            </button>
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                const n = Number(chapterInput);
                if (Number.isInteger(n) && n > 0) void handleDirectUnlock(n);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                min={1}
                value={chapterInput}
                onChange={(e) => setChapterInput(e.target.value)}
                placeholder="رقم فصل..."
                aria-label="رقم الفصل للفتح المباشر"
                className="tap-target tabular w-28 rounded-xl border px-3 text-sm"
                style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)', color: 'var(--ink)' }}
              />
              <button
                type="submit"
                disabled={!canDirectUnlock || unlockingChapter || !chapterInput.trim()}
                className="ct-surface-btn tap-target rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-45"
              >
                فتح
              </button>
            </form>
          </div>
        </section>
      ) : null}

      {/* 5. Category 5 Aura Wardrobe & Dao Title */}
      {activeCategory === 5 ? (
        <AuraWardrobe
          ownedAuras={snapshot?.auras ?? []}
          equippedAura={snapshot?.equipped ?? null}
          daoTitleUnlocked={Boolean(data.activeEffects?.dao_title_unlocked)}
          equippedDaoTitle={data.activeEffects?.equipped_dao_title ?? null}
          isOffline={isOffline}
          onRefresh={refreshAll}
          onToast={pushToast}
        />
      ) : null}
      </>
      )}

      {/* 5b. Archived Items Restore Dialog */}
      <ArchivedItemsDialog
        open={archivedOpen}
        items={snapshot?.archivedItems ?? []}
        pendingByTarget={pendingByTarget}
        isOffline={isOffline}
        onClose={() => setArchivedOpen(false)}
        onChanged={async (msg) => {
          pushToast(msg, 'success');
          await refreshAll();
        }}
        onError={(msg) => pushToast(msg, 'danger')}
      />

      {/* 6. Purchase Confirmation Sheet */}
      <PurchaseSheet
        quote={buyQuote}
        currentBalances={{
          stones: accountState.stone_balance,
          availableContribution,
          worldEssence: accountState.world_essence,
        }}
        isOffline={isOffline}
        onClose={() => setBuyQuote(null)}
        onSuccess={handleBuySuccess}
        onStaleRefresh={handleStaleRefresh}
      />

      {/* 7. Universal Effect Composer Dialog */}
      <EffectComposerDialog
        open={editorState.open}
        quote={editorState.quote}
        shopLocked={snapshot?.locked ?? Boolean(accountState.shop_locked)}
        gateInitialized={Boolean(accountState.gate_initialized)}
        settingsVersion={settingsVersion}
        pendingDueAt={editorState.quote ? (pendingByTarget.get(editorState.quote.itemId) ?? null) : null}
        gapQi={gapQi}
        pacingScale={settings.progression.realm_pacing_scale}
        landmarkLevels={landmarkLevels}
        isOffline={isOffline}
        onClose={() => setEditorState({ open: false, quote: null })}
        onSaved={async (msg) => {
          pushToast(msg, 'success');
          await refreshAll();
        }}
      />
    </div>
  );
}
