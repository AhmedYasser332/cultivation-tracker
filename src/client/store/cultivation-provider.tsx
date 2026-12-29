'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { emitStageEvent, subscribeStageEvents, type StageActionEvent } from './stage-events';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { playNaturalSound } from '@/client/audio/natural-audio';
import type { AppTab, BootstrapSnapshot } from '@/client/types/bootstrap';
import { useShellPreferences } from './shell-preferences';
import { useBootstrapRefresh } from './bootstrap-refresh';
import { createClaimQueue, type ClaimQueue } from './claim-queue';
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { getIsoWeekBounds } from '@/domain/sect';
import type { ThemeId } from '@/domain/types';

export type ActiveOverlay =
  | null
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

const CultivationContext = createContext<CultivationContextValue | null>(null);

export function CultivationProvider({ children }: { children: ReactNode }) {
  const preferences = useShellPreferences();
  const [activeTab, changeTab] = useState<AppTab>('sanctum');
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

  const setActiveTab = useCallback((tab: AppTab) => {
    if (tab === activeTab) return;
    if (settingsDirty && !window.confirm('تجاهل تغييرات الإعدادات غير المحفوظة؟')) return;
    if (settingsDirty && data) applyThemePreview(data.settings.account.theme);
    changeTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab, settingsDirty, data, applyThemePreview]);

  const openShopInventory = useCallback(() => {
    setShopSubTab('inventory');
    setActiveTab('shop');
  }, [setActiveTab]);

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
      if (!mission?.completed || mission.claimed) return false;
      const today = formatIsoDateInTimezone(Date.now(), snap.settings.account.iana_timezone);
      return mission.periodKey === (mission.periodType === 'daily' ? today : getIsoWeekBounds(today).weekKey);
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
      if (settingsDirty || overlay || preferences.atlasOpen || claimQueue.hasActive()) return;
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
  }, [refreshBootstrap, settingsDirty, overlay, preferences.atlasOpen, claimQueue, lastFetchMsRef]);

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

  const value = useMemo<CultivationContextValue>(
    () => ({
      data,
      loading,
      loadError,
      isOffline,
      activeTab,
      setActiveTab,
      shopSubTab,
      setShopSubTab,
      openShopInventory,
      ...preferences,
      claimQueue,
      activeBreakthroughCelebration,
      setActiveBreakthroughCelebration,
      overlay,
      setOverlay,
      emitStageEvent,
      latestStageEvent,
      syncing,
      triggerSync,
      refreshBootstrap,
      applyThemePreview,
      playFeedbackSound,
      toasts,
      pushToast,
      dismissToast,
      settingsDirty,
      setSettingsDirty,
      canInstallPwa: deferredInstallPrompt !== null,
      promptInstallPwa,
    }),
    [
      data,
      loading,
      loadError,
      isOffline,
      activeTab,
      setActiveTab,
      shopSubTab,
      openShopInventory,
      preferences,
      claimQueue,
      activeBreakthroughCelebration,
      overlay,
      latestStageEvent,
      syncing,
      triggerSync,
      refreshBootstrap,
      applyThemePreview,
      playFeedbackSound,
      toasts,
      pushToast,
      dismissToast,
      settingsDirty,
      deferredInstallPrompt,
      promptInstallPwa,
    ]
  );

  return <CultivationContext.Provider value={value}>{children}</CultivationContext.Provider>;
}

export function useCultivation() {
  const ctx = useContext(CultivationContext);
  if (!ctx) throw new Error('useCultivation must be used inside CultivationProvider');
  return ctx;
}
