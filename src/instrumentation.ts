export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.DISABLE_SCHEDULER === '1'
  ) {
    return;
  }

  const { registerAllSyncPollHandlers } = await import('@/server/services/sync-orchestrator');
  const { startInProcessSchedulerOnce } = await import('@/server/services/scheduler');
  registerAllSyncPollHandlers();
  await startInProcessSchedulerOnce();
}
