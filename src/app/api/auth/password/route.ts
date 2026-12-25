import { z } from 'zod';
import { getEnv } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import {
  buildSessionSetCookieHeader,
  createOwnerSession,
  jsonNoStore,
  requireOwnerMutation,
  requireOwnerSession,
  resolveClientIp,
} from '@/server/security/auth';
import { hashPasswordScrypt } from '@/server/security/crypto';
import { verifyOwnerPasswordForIp } from '@/server/services/auth-service';

export const dynamic = 'force-dynamic';

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(6, 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل').max(256),
});

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  if (!getEnv().AUTH_REQUIRED) {
    return jsonNoStore({ error: 'AUTH_DISABLED' }, 400);
  }

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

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

  const parsed = ChangePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      {
        error: 'VALIDATION_ERROR',
        detail: parsed.error.issues[0]?.message ?? 'بيانات غير صالحة',
      },
      400
    );
  }

  const verified = await verifyOwnerPasswordForIp(parsed.data.currentPassword, clientIp);
  if (!verified.ok) {
    return jsonNoStore(
      { error: verified.error, retryAfterSeconds: verified.retryAfterSeconds },
      verified.status
    );
  }

  const newHash = hashPasswordScrypt(parsed.data.newPassword);
  await dbRpc.syncOwnerPassword(newHash);

  // Immediately issue a fresh session cookie for this browser while other devices are revoked
  const { rawToken } = await createOwnerSession(req.headers.get('user-agent'));
  return jsonNoStore(
    { ok: true },
    200,
    { 'Set-Cookie': buildSessionSetCookieHeader(rawToken) }
  );
}
