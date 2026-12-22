'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { playNaturalSound } from '@/client/audio/natural-audio';
import type {
  AppTab,
  AtlasState,
  BootstrapSnapshot,
  MotionMode,
  NavPosition,
} from '@/client/types/bootstrap';
import type { FontScaleOption } from '@/domain/themes';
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

const OFFLINE_SNAPSHOT_KEY = 'ct_offline_snapshot_v1';

const prefListeners = new Set<() => void>();
function subscribeLocalPrefs(cb: () => void) {
  prefListeners.add(cb);
  const onStorage = () => cb();
  window.addEventListener('storage', onStorage);
  return () => {
    prefListeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}
function notifyLocalPrefs() {
  for (const cb of prefListeners) cb();
}
function readAtlasPref(): AtlasState {
  try {
    const v = window.localStorage.getItem('ct_atlas_state');
    if (v === 'expanded' || v === 'collapsed' || v === 'hidden') return v;
  } catch {
    // ignore
  }
  return 'expanded';
}
function readNavPref(): NavPosition {
  try {
    const v = window.localStorage.getItem('ct_nav_position');
    if (v === 'bottom' || v === 'top') return v;
  } catch {
    // ignore
  }
  return 'bottom';
}
function readFontScalePref(): FontScaleOption {
  try {
    const n = Number(window.localStorage.getItem('ct_font_scale') || '100');
    if (n === 90 || n === 100 || n === 115 || n === 130) return n;
  } catch {
    // ignore
  }
  return 100;
}
function readMotionPref(): MotionMode {
  try {
    const v = window.localStorage.getItem('ct_motion_mode');
    if (v === 'full' || v === 'system' || v === 'reduced') return v;
  } catch {
    // ignore
  }
  return 'full';
}

interface CultivationContextValue {
  data: BootstrapSnapshot | null;
  loading: boolean;
  loadError: string | null;
  isOffline: boolean;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  atlasState: AtlasState;
  setAtlasState: (state: AtlasState) => void;
  cycleAtlasState: () => void;
  navPosition: NavPosition;
  setNavPosition: (pos: NavPosition) => void;
  fontScale: FontScaleOption;
  setFontScale: (scale: FontScaleOption) => void;
  motionMode: MotionMode;
  setMotionMode: (mode: MotionMode) => void;
  overlay: ActiveOverlay;
  setOverlay: (overlay: ActiveOverlay) => void;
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
  const [data, setData] = useState<BootstrapSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('sanctum');
  const atlasState = useSyncExternalStore<AtlasState>(
    subscribeLocalPrefs,
    readAtlasPref,
    () => 'expanded'
  );
  const navPosition = useSyncExternalStore<NavPosition>(
    subscribeLocalPrefs,
    readNavPref,
    () => 'bottom'
  );
  const fontScale = useSyncExternalStore<FontScaleOption>(
    subscribeLocalPrefs,
    readFontScalePref,
    () => 100
  );
  const motionMode = useSyncExternalStore<MotionMode>(
    subscribeLocalPrefs,
    readMotionPref,
    () => 'full'
  );
  const [overlay, setOverlay] = useState<ActiveOverlay>(null);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const lastFetchMsRef = useRef(0);
  const inFlightRefreshRef = useRef(false);
  const settingsDirtyRef = useRef(false);
  const overlayRef = useRef<ActiveOverlay>(null);

  useEffect(() => {
    settingsDirtyRef.current = settingsDirty;
  }, [settingsDirty]);

  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);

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

  const setAtlasState = useCallback((next: AtlasState) => {
    try {
      window.localStorage.setItem('ct_atlas_state', next);
    } catch {
      // Ignore
    }
    notifyLocalPrefs();
  }, []);

  const cycleAtlasState = useCallback(() => {
    const prev = readAtlasPref();
    const next: AtlasState =
      prev === 'expanded' ? 'collapsed' : prev === 'collapsed' ? 'hidden' : 'expanded';
    try {
      window.localStorage.setItem('ct_atlas_state', next);
    } catch {
      // Ignore
    }
    notifyLocalPrefs();
  }, []);

  const setNavPosition = useCallback((pos: NavPosition) => {
    try {
      window.localStorage.setItem('ct_nav_position', pos);
    } catch {
      // Ignore
    }
    notifyLocalPrefs();
  }, []);

  const setFontScale = useCallback((scale: FontScaleOption) => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--ct-font-scale', String(scale / 100));
    }
    try {
      window.localStorage.setItem('ct_font_scale', String(scale));
    } catch {
      // Ignore
    }
    notifyLocalPrefs();
  }, []);

  const setMotionMode = useCallback((mode: MotionMode) => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.motion = mode;
    }
    try {
      window.localStorage.setItem('ct_motion_mode', mode);
    } catch {
      // Ignore
    }
    notifyLocalPrefs();
  }, []);

  // Sync fontScale & motionMode to DOM
  useEffect(() => {
    document.documentElement.style.setProperty('--ct-font-scale', String(fontScale / 100));
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.dataset.motion = motionMode;
  }, [motionMode]);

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

  const refreshBootstrap = useCallback(
    async (silent = false): Promise<BootstrapSnapshot | null> => {
      if (inFlightRefreshRef.current) return null;
      inFlightRefreshRef.current = true;
      lastFetchMsRef.current = Date.now();
      if (!silent) setLoading(true);
      try {
        const snap = await apiFetchJson<BootstrapSnapshot>('/api/bootstrap');
        lastFetchMsRef.current = Date.now();
        setData(snap);
        setIsOffline(false);
        setLoadError(null);
        applyThemePreview(snap.settings.account.theme);
        try {
          window.localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snap));
        } catch {
          // Ignore quota error
        }
        return snap;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          return null;
        }
        // Fallback to cached offline snapshot for read-only continuity
        try {
          const cached = window.localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
          if (cached) {
            const parsed = JSON.parse(cached) as BootstrapSnapshot;
            setData((prev) => prev ?? parsed);
            setIsOffline(true);
            setLoadError(null);
            return parsed;
          }
        } catch {
          // Ignore corrupt cache
        }
        setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الصقل');
        return null;
      } finally {
        inFlightRefreshRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [applyThemePreview]
  );

  useEffect(() => {
    let cancelled = false;
    apiFetchJson<BootstrapSnapshot>('/api/bootstrap')
      .then((snap) => {
        if (cancelled) return;
        lastFetchMsRef.current = Date.now();
        setData(snap);
        setIsOffline(false);
        setLoadError(null);
        applyThemePreview(snap.settings.account.theme);
        try {
          window.localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snap));
        } catch {
          // Ignore quota error
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiRequestError && err.status === 401) return;
        try {
          const cached = window.localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
          if (cached) {
            setData(JSON.parse(cached) as BootstrapSnapshot);
            setIsOffline(true);
            setLoadError(null);
            return;
          }
        } catch {
          // Ignore corrupt cache
        }
        setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الصقل');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyThemePreview]);

  // Smart visibility/focus refresh (throttled >= 15s, never overwrites dirty Settings or open dialogs)
  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      if (settingsDirtyRef.current || overlayRef.current !== null) return;
      if (Date.now() - lastFetchMsRef.current < 15_000) return;
      void refreshBootstrap(true);
    };
    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [refreshBootstrap]);

  const playFeedbackSound = useCallback(() => {
    if (!data?.settings.account.sound_enabled) return;
    playNaturalSound(data.settings.account.sound_id, data.settings.account.sound_volume);
  }, [data]);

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
        const freshSnap = await refreshBootstrap(true);

        const list = res.results ?? [];
        const totalQi = list.reduce((s, r) => s + (r.qiDelta ?? 0), 0);
        const totalStones = list.reduce((s, r) => s + (r.stoneDelta ?? 0), 0);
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
      atlasState,
      setAtlasState,
      cycleAtlasState,
      navPosition,
      setNavPosition,
      fontScale,
      setFontScale,
      motionMode,
      setMotionMode,
      overlay,
      setOverlay,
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
      atlasState,
      setAtlasState,
      cycleAtlasState,
      navPosition,
      setNavPosition,
      fontScale,
      setFontScale,
      motionMode,
      setMotionMode,
      overlay,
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
