let prewarmPromise: Promise<unknown> | null = null;

export function prewarmCultivatorStage(): void {
  if (typeof window === 'undefined' || prewarmPromise) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  prewarmPromise = import('./scene').catch(() => {
    prewarmPromise = null;
  });
}
