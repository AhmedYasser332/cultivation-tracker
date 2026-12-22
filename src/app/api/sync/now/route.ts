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
  const rawBody = await req.text();
  if (rawBody.trim().length > 0) {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawBody);
    } catch {
      return jsonNoStore({ error: 'INVALID_JSON', message: 'Invalid JSON body' }, 400);
    }
    const parsed = SyncNowSchema.safeParse(rawJson);
    if (!parsed.success) {
      return jsonNoStore(
        { error: 'INVALID_SYNC_PAYLOAD', message: 'Invalid sources payload' },
        400
      );
    }
    if (parsed.data.sources && parsed.data.sources.length > 0) {
      sources = Array.from(new Set(parsed.data.sources));
    }
  }

  const out = await runManualSyncAll(sources);
  const allBudget = out.results.length > 0 && out.results.every((r) => r.status === 'skipped_budget');

  if (allBudget) {
    const maxRetry = Math.max(...out.results.map((r) => r.retryAfterSeconds ?? 60));
    return jsonNoStore({ error: 'TOGGL_BUDGET_EXHAUSTED', retryAfterSeconds: maxRetry, ...out }, 429);
  }

  return jsonNoStore(out, 200);
}
