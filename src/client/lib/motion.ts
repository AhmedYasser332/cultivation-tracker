import { useSyncExternalStore } from 'react';
import type { MotionMode } from '@/client/types/bootstrap';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function getSystemPrefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION_QUERY).matches
    : false;
}

export function readDocumentMotionMode(): MotionMode {
  if (typeof document === 'undefined') return 'system';
  const raw = document.documentElement.dataset.motion;
  return raw === 'full' || raw === 'reduced' || raw === 'system' ? raw : 'system';
}

export function isReducedMotionActive(mode: MotionMode = readDocumentMotionMode()): boolean {
  if (mode === 'reduced') return true;
  if (mode === 'full') return false;
  return getSystemPrefersReducedMotion();
}

export function subscribeSystemMotionChange(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

export function useReducedMotion(mode: MotionMode): boolean {
  const systemReduced = useSyncExternalStore(
    subscribeSystemMotionChange,
    getSystemPrefersReducedMotion,
    () => false
  );
  if (mode === 'reduced') return true;
  if (mode === 'full') return false;
  return systemReduced;
}
