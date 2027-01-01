import { isReducedMotionActive } from '@/client/lib/motion';

let prewarmPromise: Promise<unknown> | null = null;

export function prewarmCultivatorStage(): void {
  if (typeof window === 'undefined' || prewarmPromise) return;
  if (isReducedMotionActive()) return;
  prewarmPromise = import('./scene').catch(() => {
    prewarmPromise = null;
  });
}
