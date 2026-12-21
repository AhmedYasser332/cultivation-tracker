import { z } from 'zod';
import { connectMohasbaWithNativeLogin } from '@/server/connectors/mohasba';
import { testAndSaveTimestripeConnection } from '@/server/connectors/timestripe';
import { testAndSaveTogglConnection } from '@/server/connectors/toggl';
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

const TogglTestSchema = z.object({
  apiToken: z.string().trim().min(10).max(256),
  baselineMode: z.enum(['now', 'start_of_today']).optional().default('now'),
});

const TimestripeTestSchema = z.object({
  apiKey: z.string().trim().min(10).max(512),
});

const MohasbaTestSchema = z.object({
  baseUrl: z.string().url(),
  username: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(256),
  baselineMode: z.enum(['today', 'tomorrow']).optional().default('today'),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ source: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const { source } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';

  if (source === 'toggl') {
    const parsed = TogglTestSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
    const res = await testAndSaveTogglConnection({
      apiToken: parsed.data.apiToken,
      baselineMode: parsed.data.baselineMode,
      ianaTimezone: tz,
    });
    return jsonNoStore(res, res.ok ? 200 : res.status);
  }

  if (source === 'timestripe') {
    const parsed = TimestripeTestSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
    const res = await testAndSaveTimestripeConnection(parsed.data.apiKey);
    return jsonNoStore(res, res.ok ? 200 : res.status);
  }

  if (source === 'mohasba') {
    const parsed = MohasbaTestSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
    const res = await connectMohasbaWithNativeLogin({
      baseUrl: parsed.data.baseUrl,
      username: parsed.data.username,
      password: parsed.data.password,
      baselineMode: parsed.data.baselineMode,
      ianaTimezone: tz,
    });
    return jsonNoStore(res, res.ok ? 200 : res.status);
  }

  return jsonNoStore({ error: 'NOT_FOUND' }, 404);
}
