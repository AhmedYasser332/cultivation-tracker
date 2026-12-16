import { z } from 'zod';
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { runManualSyncAll } from '@/server/services/sync-orchestrator';

export const dynamic = 'force-dynamic';

const SyncNowSchema = z.object({
  sources: z.array(z.enum(['toggl', 'timestripe', 'mohasba'])).optional(),
});

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  let sources: Array<'toggl' | 'timestripe' | 'mohasba'> | undefined;
  try {
    const raw = await req.json();
    const parsed = SyncNowSchema.safeParse(raw);
    if (parsed.success) sources = parsed.data.sources;
  } catch {
    // Empty body syncs all enabled sources
  }

  const out = await runManualSyncAll(sources);
  const allCooldown = out.results.length > 0 && out.results.every((r) => r.status === 'cooldown');
  const allBudget = out.results.length > 0 && out.results.every((r) => r.status === 'skipped_budget');

  if (allCooldown) {
    const maxRetry = Math.max(...out.results.map((r) => r.retryAfterSeconds ?? 1));
    return jsonNoStore({ error: 'COOLDOWN_ACTIVE', retryAfterSeconds: maxRetry, ...out }, 429);
  }
  if (allBudget) {
    const maxRetry = Math.max(...out.results.map((r) => r.retryAfterSeconds ?? 60));
    return jsonNoStore({ error: 'TOGGL_BUDGET_EXHAUSTED', retryAfterSeconds: maxRetry, ...out }, 429);
  }

  return jsonNoStore(out, 200);
}
