export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  ) {
    return;
  }

  const { registerAllSyncPollHandlers } = await import('@/server/services/sync-orchestrator');
  const { startInProcessSchedulerOnce } = await import('@/server/services/scheduler');
  registerAllSyncPollHandlers();
  await startInProcessSchedulerOnce();
}
