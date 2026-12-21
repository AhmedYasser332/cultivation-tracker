import { z } from 'zod';
import {
  buildSessionSetCookieHeader,
  createOwnerSession,
  jsonNoStore,
  requireOwnerMutation,
  resolveClientIp,
} from '@/server/security/auth';
import { verifyOwnerPasswordForIp } from '@/server/services/auth-service';

export const dynamic = 'force-dynamic';

const LoginSchema = z.object({
  password: z.string().min(1).max(256),
});

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const clientIp = resolveClientIp(req);
  if (!clientIp) {
    return jsonNoStore({ error: 'CSRF_FORBIDDEN', detail: 'Missing client IP header' }, 403);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const verified = await verifyOwnerPasswordForIp(parsed.data.password, clientIp);
  if (!verified.ok) {
    return jsonNoStore(
      { error: verified.error, retryAfterSeconds: verified.retryAfterSeconds },
      verified.status
    );
  }

  const { rawToken } = await createOwnerSession(req.headers.get('user-agent'));
  return jsonNoStore(
    { ok: true },
    200,
    { 'Set-Cookie': buildSessionSetCookieHeader(rawToken) }
  );
}
