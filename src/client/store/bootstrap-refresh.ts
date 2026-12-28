'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import type { BootstrapSnapshot } from '@/client/types/bootstrap';
import type { ThemeId } from '@/domain/types';

const OFFLINE_SNAPSHOT_KEY = 'ct_offline_snapshot_v1';

export function useBootstrapRefresh(applyThemePreview: (theme: ThemeId) => void, settingsDirty: boolean) {
  const [data, setData] = useState<BootstrapSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const lastFetchMsRef = useRef(0);
  const refreshGenerationRef = useRef(0);
  const live = useRef<BootstrapSnapshot | null>(null);
  const settingsDirtyRef = useRef(false);
  useEffect(() => { settingsDirtyRef.current = settingsDirty; }, [settingsDirty]);

  const refreshBootstrap = useCallback(
    async (silent = false): Promise<BootstrapSnapshot | null> => {
      const generation = ++refreshGenerationRef.current;
      lastFetchMsRef.current = Date.now();
      if (!silent) setLoading(true);
      try {
        const snap = await apiFetchJson<BootstrapSnapshot>('/api/bootstrap');
        if (generation !== refreshGenerationRef.current) return null;
        live.current = snap;
        lastFetchMsRef.current = Date.now();
        setData(snap);
        setIsOffline(false);
        setLoadError(null);
        if (!settingsDirtyRef.current) applyThemePreview(snap.settings.account.theme);
        try {
          window.localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snap));
        } catch {
          // Ignore quota error
        }
        return snap;
      } catch (err) {
        if (generation !== refreshGenerationRef.current) return null;
        live.current = null;
        setIsOffline(true);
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
            return null;
          }
        } catch {
          // Ignore corrupt cache
        }
        setLoadError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الصقل');
        return null;
      } finally {
        if (generation === refreshGenerationRef.current) setLoading(false);
      }
    },
    [applyThemePreview]
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void refreshBootstrap(true); });
    return () => {
      cancelled = true;
      refreshGenerationRef.current += 1;
    };
  }, [refreshBootstrap]);

  return { data, loading, loadError, isOffline, live, lastFetchMsRef, refreshBootstrap };
}
