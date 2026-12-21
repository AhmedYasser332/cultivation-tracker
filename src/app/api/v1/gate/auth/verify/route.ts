import { z } from 'zod';
import { jsonNoStore, requireGateSecret, resolveClientIp } from '@/server/security/auth';
import { verifyOwnerPasswordForIp } from '@/server/services/auth-service';

export const dynamic = 'force-dynamic';

const GateVerifySchema = z.object({
  password: z.string().min(1).max(256),
});

export async function POST(req: Request) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const clientIp = resolveClientIp(req, { allowForwardedClientIp: true });
  if (!clientIp) {
    return jsonNoStore({ error: 'VALIDATION_ERROR', detail: 'Missing X-Client-IP header' }, 400);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const parsed = GateVerifySchema.safeParse(body);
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

  return jsonNoStore({ ok: true, sessionEpoch: verified.sessionEpoch }, 200);
}
