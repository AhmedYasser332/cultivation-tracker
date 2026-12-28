'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import type { BootstrapSnapshot } from '@/client/types/bootstrap';
import type { ThemeId } from '@/domain/types';

import {clearOfflineSnapshot, offlineHints, readOfflineSnapshot, writeOfflineSnapshot} from './offline-snapshot';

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
        writeOfflineSnapshot(snap);
        return snap;
      } catch (err) {
        if (generation !== refreshGenerationRef.current) return null;
        live.current = null;
        setIsOffline(true);
        if (err instanceof ApiRequestError && err.status === 401) {
          clearOfflineSnapshot();
          setData(null);
          return null;
        }
        // Fallback to cached offline snapshot for read-only continuity
        const cached = readOfflineSnapshot();
        setData(prev => cached ?? (prev && {...prev,...offlineHints,activeSeclusion:null}));
        if (cached) {
          setLoadError(null);
          return null;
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
