'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { FontScaleOption } from '@/domain/themes';
import type { MotionMode } from '@/client/types/bootstrap';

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
function readAtlasPref() {
  try {
    return window.localStorage.getItem('ct_atlas_open') === 'true';
  } catch {
    return false;
  }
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

function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preferences are optional in restricted browsing contexts.
  }
  notifyLocalPrefs();
}

const setFontScale = (value: FontScaleOption) => save('ct_font_scale', String(value));
const setMotionMode = (value: MotionMode) => save('ct_motion_mode', value);
const setAtlasOpen = (value: boolean) => save('ct_atlas_open', String(value));

export function useShellPreferences() {
  const atlasOpen = useSyncExternalStore(subscribeLocalPrefs, readAtlasPref, () => false);
  const toggleAtlas = useCallback(() => setAtlasOpen(!readAtlasPref()), []);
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
  useEffect(() => {
    try {
      for (const key of ['ct_atlas_state', 'ct_nav_position']) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      }
    } catch {
      // Storage blocked.
    }
  }, []);

  // Sync fontScale & motionMode to DOM
  useEffect(() => {
    document.documentElement.style.setProperty('--ct-font-scale', String(fontScale / 100));
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.dataset.motion = motionMode;
  }, [motionMode]);

  return useMemo(() => ({
    atlasOpen, setAtlasOpen, toggleAtlas, fontScale, setFontScale, motionMode, setMotionMode,
  }), [atlasOpen, toggleAtlas, fontScale, motionMode]);
}
