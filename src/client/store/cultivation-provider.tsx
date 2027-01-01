'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import { AppDialog } from '../components/overlays/AppDialog';
import { isJump, requiresDiscard, visit, type Destination } from './navigation';
import { emitStageEvent, subscribeStageEvents, type StageActionEvent } from './stage-events';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { playNaturalSound } from '@/client/audio/natural-audio';
import type { AppTab, BootstrapSnapshot } from '@/client/types/bootstrap';
import { useShellPreferences } from './shell-preferences';
import { useBootstrapRefresh } from './bootstrap-refresh';
import { createClaimQueue, type ClaimQueue } from './claim-queue';
import type { ThemeId } from '@/domain/types';

export type ActiveOverlay =
  | null
  | 'palette'
  | 'manual'
  | 'quarantine'
  | 'diagnostics'
  | 'themes'
  | 'breakthrough'
  | 'mohasbaReconnect'
  | 'shortcuts';

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  text: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Celebration = { fromRank: number; toRank: number; key: number } | null;

interface CultivationContextValue extends ReturnType<typeof useShellPreferences> {
  claimQueue: ClaimQueue;
  activeBreakthroughCelebration: Celebration;
  setActiveBreakthroughCelebration: (value: Celebration) => void;
  data: BootstrapSnapshot | null;
  loading: boolean;
  loadError: string | null;
  isOffline: boolean;
  activeTab: AppTab;
  visitedTabs: Set<AppTab>;
  destination: Destination;
  navigateTo: (destination: Destination) => void;
  discardVersion: number;
  setActiveTab: (tab: AppTab) => void;
  shopSubTab: 'catalog' | 'inventory';
  setShopSubTab: (sub: 'catalog' | 'inventory') => void;
  openShopInventory: () => void;
  overlay: ActiveOverlay;
  setOverlay: (overlay: ActiveOverlay) => void;
  emitStageEvent: typeof emitStageEvent;
  latestStageEvent: StageActionEvent | null;
  syncing: boolean;
  triggerSync: (sources?: Array<'toggl' | 'timestripe' | 'mohasba'>) => Promise<void>;
  refreshBootstrap: (silent?: boolean) => Promise<BootstrapSnapshot | null>;
  applyThemePreview: (theme: ThemeId) => void;
  playFeedbackSound: () => void;
  toasts: ToastItem[];
  pushToast: (text: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  settingsDirty: boolean;
  setSettingsDirty: (dirty: boolean) => void;
  canInstallPwa: boolean;
  promptInstallPwa: () => Promise<void>;
}

type Data = Pick<CultivationContextValue,
  'data' | 'loading' | 'loadError' | 'isOffline' | 'refreshBootstrap' | 'applyThemePreview' |
  'claimQueue' | 'playFeedbackSound' | 'emitStageEvent' | 'pushToast' | 'syncing' | 'triggerSync'>;
type Toasts = Pick<CultivationContextValue, 'toasts' | 'pushToast' | 'dismissToast'>;
type Ui = Omit<CultivationContextValue, keyof Data | keyof Toasts>;

type Navigation = Pick<Ui, 'activeTab' | 'visitedTabs' | 'destination' | 'navigateTo' | 'setActiveTab' |
  'shopSubTab' | 'setShopSubTab' | 'openShopInventory' | 'setOverlay' | 'setSettingsDirty'>;

const NavigationContext = createContext<Navigation | null>(null);
const CultivationDataContext = createContext<Data | null>(null);
const CultivationUiContext = createContext<Ui | null>(null);
const CultivationToastContext = createContext<Toasts | null>(null);

export function CultivationProvider({ children }: { children: ReactNode }) {
  const preferences = useShellPreferences();
  const [destination, setDestination] = useState<Destination>({ tab: 'sanctum' });
  const activeTab = destination.tab;
  const [visitedTabs, setVisitedTabs] = useState(() => new Set<AppTab>(['sanctum']));
  const scroll = useRef(new Map<AppTab, number>());
  const [pending, setPending] = useState<Destination | null>(null);
  const [discardVersion, setDiscardVersion] = useState(0);
  const [shopSubTab, setShopSubTab] = useState<'catalog' | 'inventory'>('catalog');
  const [activeBreakthroughCelebration, setActiveBreakthroughCelebration] = useState<Celebration>(null);
  const [overlay, setOverlay] = useState<ActiveOverlay>(null);
  const [latestStageEvent, setLatestStageEvent] = useState<StageActionEvent | null>(null);
  useEffect(() => subscribeStageEvents(setLatestStageEvent), []);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const pushToast = useCallback((text: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyThemePreview = useCallback((theme: ThemeId) => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('ct_theme', theme);
    } catch {
      // Ignore storage error
    }
  }, []);

  const { data, loading, loadError, isOffline, live, lastFetchMsRef, refreshBootstrap } =
    useBootstrapRefresh(applyThemePreview, settingsDirty);

  const go = useCallback((target: Destination) => {
    if (target.tab === activeTab && !isJump(target)) return;
    scroll.current.set(activeTab, window.scrollY);
    setVisitedTabs(previous => visit(previous, target.tab));
    if (target.shopSubTab || target.shopCategory) setShopSubTab(target.shopSubTab ?? 'catalog');
    setDestination({ ...target });
  }, [activeTab]);

  const navigateTo = useCallback((target: Destination) => {
    if (requiresDiscard(settingsDirty, target)) setPending(target);
    else go(target);
  }, [settingsDirty, go]);

  const setActiveTab = useCallback((tab: AppTab) => navigateTo({ tab }), [navigateTo]);
  const openShopInventory = useCallback(() => {
    navigateTo({ tab: 'shop', shopSubTab: 'inventory' });
  }, [navigateTo]);

  useLayoutEffect(() => {
    const top = isJump(destination) ? 0 : scroll.current.get(destination.tab) ?? 0;
    window.scrollTo({ top, behavior: 'instant' });
  }, [destination]);

  function discard() {
    if (!pending) return;
    if (data) applyThemePreview(data.settings.account.theme);
    setSettingsDirty(false);
    setDiscardVersion(version => version + 1);
    setPending(null);
    go(pending);
  }

  const playFeedbackSound = useCallback(() => {
    const account = (live.current ?? data)?.settings.account;
    if (account?.sound_enabled) playNaturalSound(account.sound_id, account.sound_volume);
  }, [live, data]);

  const [claimQueue] = useState(() => createClaimQueue({
    refreshBootstrap, playFeedbackSound, pushToast,
    isCurrent(key) {
      const snap = live.current;
      if (!snap || navigator.onLine === false) return false;
      const mission = snap.sectSnapshot?.missions.find(m => m.claimKey === key);
      // SQL checks the rendered period under lock, even across midnight.
      return Boolean(mission?.completed && !mission.claimed);
    },
  }));

  useEffect(() => {
    if (!isOffline && data?.sectSnapshot) claimQueue.reconcile(data.sectSnapshot.missions);
  }, [data, isOffline, claimQueue]);

  // Register Service Worker & PWA install prompt listener
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const onInstallPrompt = (ev: Event) => {
      ev.preventDefault();
      setDeferredInstallPrompt(ev as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt);
  }, []);

  const promptInstallPwa = useCallback(async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setDeferredInstallPrompt(null);
      pushToast('تمت إضافة التطبيق إلى الشاشة الرئيسية بنجاح', 'success');
    }
  }, [deferredInstallPrompt, pushToast]);

  // Smart visibility/focus refresh (throttled >= 15s, never overwrites dirty Settings or open dialogs)
  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      if (overlay || preferences.atlasOpen || claimQueue.hasActive()) return;
      if (Date.now() - lastFetchMsRef.current < 15_000) return;
      void refreshBootstrap(true);
    };
    const reconnect = () => {
      if (!claimQueue.hasActive()) void refreshBootstrap(true);
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [refreshBootstrap, overlay, preferences.atlasOpen, claimQueue, lastFetchMsRef]);

  const triggerSync = useCallback(
    async (sources?: Array<'toggl' | 'timestripe' | 'mohasba'>) => {
      if (syncing) return;
      setSyncing(true);
      try {
        const res = await apiFetchJson<{
          results?: Array<{
            source: string;
            status: string;
            qiDelta?: number;
            stoneDelta?: number;
            errorCode?: string;
            errorMessage?: string;
          }>;
          cooldownWarning?: { secondsAgo: number; windowSeconds: number } | null;
        }>('/api/sync/now', {
          method: 'POST',
          body: sources ? { sources } : {},
        });

        const list = res.results ?? [];
        const totalQi = list.reduce((s, r) => s + (r.qiDelta ?? 0), 0);
        const totalStones = list.reduce((s, r) => s + (r.stoneDelta ?? 0), 0);
        if (totalQi > 0 || totalStones > 0) {
          emitStageEvent('deed', { titleAr: 'حصيلة المزامنة', deltas: { qi: totalQi, stones: totalStones } });
        }
        const freshSnap = await refreshBootstrap(true);
        const needsReconnect = list.find((r) => r.status === 'needs_reconnect');
        const failedSources = list.filter((r) => r.status === 'error');
        const allLocked = list.length > 0 && list.every((r) => r.status === 'locked');
        const togglBudgetSkipped = list.some((r) => r.source === 'toggl' && r.status === 'skipped_budget');
        const includesToggl = !sources || sources.includes('toggl');
        const budgetUsed = freshSnap?.syncStatus.togglBudgetUsed ?? data?.syncStatus.togglBudgetUsed ?? 0;
        const budgetLimit = freshSnap?.syncStatus.togglBudgetLimit ?? data?.syncStatus.togglBudgetLimit ?? 12;

        if (res.cooldownWarning) {
          const budgetNote = includesToggl ? ` (حصة Toggl: ${budgetUsed}/${budgetLimit})` : '';
          pushToast(
            `تنبيه: آخر مزامنة يدوية كانت منذ ${res.cooldownWarning.secondsAgo} ثانية — تم التنفيذ${budgetNote}`,
            'warning'
          );
        }
        if (togglBudgetSkipped) {
          pushToast(
            `تم تخطي Toggl لاكتمال الحصة الساعية (${budgetUsed}/${budgetLimit}) مع مزامنة بقية المصادر`,
            'warning'
          );
        }

        if (needsReconnect) {
          if (needsReconnect.source === 'mohasba') {
            pushToast('انتهت جلسة محاسبة — يرجى إعادة الربط من لوحة المزامنة', 'warning');
            setOverlay('mohasbaReconnect');
          } else {
            pushToast(`يحتاج مصدر ${needsReconnect.source} لإعادة الربط من الإعدادات`, 'warning');
          }
        }
        if (failedSources.length > 0) {
          const names = failedSources.map((f) => f.source).join('، ');
          pushToast(`تعذرت مزامنة (${names}) — راجع مركز المزامنة للتفاصيل`, 'danger');
        }

        if (allLocked) {
          pushToast('المزامنة قيد التنفيذ بالفعل — حاول مجدداً بعد لحظات', 'info');
        } else if (totalQi !== 0 || totalStones !== 0) {
          playFeedbackSound();
          pushToast(
            `اكتملت المزامنة: ${totalQi >= 0 ? '+' : ''}${totalQi} Qi و ${totalStones >= 0 ? '+' : ''}${totalStones} حجر روحي`,
            'success'
          );
        } else if (!needsReconnect && failedSources.length === 0 && !togglBudgetSkipped && !res.cooldownWarning) {
          pushToast('اكتملت المزامنة — كل الأرصدة محدّثة', 'info');
        }
      } catch (err) {
        if (err instanceof ApiRequestError) {
          if (err.payload.error === 'TOGGL_BUDGET_EXHAUSTED') {
            const budgetLimit = data?.syncStatus.togglBudgetLimit ?? 12;
            pushToast(
              `تم استنفاد حصة Toggl لهذه الساعة (${budgetLimit}/${budgetLimit}) — ستتجدد تلقائياً`,
              'warning'
            );
          } else {
            pushToast(err.message, 'danger');
          }
        } else {
          pushToast('تعذر إتمام المزامنة', 'danger');
        }
      } finally {
        setSyncing(false);
      }
    },
    [syncing, data, refreshBootstrap, pushToast, playFeedbackSound]
  );

  const snapshot = useMemo<Data>(() => ({
    data, loading, loadError, isOffline, refreshBootstrap, applyThemePreview, claimQueue,
    playFeedbackSound, emitStageEvent, pushToast, syncing, triggerSync,
  }), [data, loading, loadError, isOffline, refreshBootstrap, applyThemePreview, claimQueue,
    playFeedbackSound, pushToast, syncing, triggerSync]);

  const navigation = useMemo<Navigation>(() => ({
    activeTab, visitedTabs, destination, navigateTo, setActiveTab, shopSubTab, setShopSubTab,
    openShopInventory, setOverlay, setSettingsDirty,
  }), [activeTab, visitedTabs, destination, navigateTo, setActiveTab, shopSubTab, openShopInventory]);

  const ui = useMemo<Ui>(() => ({
    ...preferences, ...navigation, discardVersion, activeBreakthroughCelebration,
    setActiveBreakthroughCelebration, overlay, latestStageEvent,
    settingsDirty, canInstallPwa: deferredInstallPrompt !== null, promptInstallPwa,
  }), [preferences, navigation, discardVersion, activeBreakthroughCelebration, overlay, latestStageEvent,
    settingsDirty, deferredInstallPrompt, promptInstallPwa]);
  const messages = useMemo(() => ({ toasts, pushToast, dismissToast }), [toasts, pushToast, dismissToast]);

  return (
    <CultivationDataContext.Provider value={snapshot}>
      <CultivationUiContext.Provider value={ui}>
        <CultivationToastContext.Provider value={messages}>
          <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>
          <AppDialog open={!!pending} title="تجاهل تغييرات الإعدادات غير المحفوظة؟"
            onClose={() => setPending(null)} footer={<>
              <button className="ct-surface-btn tap-target rounded-xl border px-3" onClick={() => setPending(null)}>البقاء في الإعدادات</button>
              <button className="tap-target rounded-xl bg-(--jade) px-3 text-(--jade-contrast)" onClick={discard}>تجاهل التغييرات والمتابعة</button>
            </>}>
            ستعود القيم إلى آخر إعدادات محفوظة.
          </AppDialog>
        </CultivationToastContext.Provider>
      </CultivationUiContext.Provider>
    </CultivationDataContext.Provider>
  );
}

function required<T>(value: T | null): T {
  if (!value) throw new Error('useCultivation must be used inside CultivationProvider');
  return value;
}
export function useCultivationData() { return required(useContext(CultivationDataContext)); }
export function useCultivationNavigation() { return required(useContext(NavigationContext)); }
export function useCultivationUi() { return required(useContext(CultivationUiContext)); }
export function useCultivationToasts() { return required(useContext(CultivationToastContext)); }

export function useCultivation(): CultivationContextValue {
  return { ...useCultivationData(), ...useCultivationUi(), ...useCultivationToasts() };
}
