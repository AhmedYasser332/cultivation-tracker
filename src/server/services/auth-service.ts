import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { sha256Hex, verifyPasswordScryptAsync } from '@/server/security/crypto';

export type PasswordVerifyResult =
  | { ok: true; sessionEpoch: number }
  | { ok: false; status: 401 | 429 | 500; error: string; retryAfterSeconds?: number };

// Serialize concurrent login attempts per IP inside this process to prevent burst bypasses
const ipLoginQueues = new Map<string, Promise<unknown>>();

export async function verifyOwnerPasswordForIp(
  password: string,
  clientIp: string
): Promise<PasswordVerifyResult> {
  const ipHash = sha256Hex(clientIp);
  const prev = ipLoginQueues.get(ipHash) ?? Promise.resolve();
  const current = prev.then(() => verifyOwnerPasswordForIpInternal(password, ipHash));
  const tail = current.then(() => undefined, () => undefined);
  ipLoginQueues.set(ipHash, tail);
  try {
    return await current;
  } finally {
    if (ipLoginQueues.get(ipHash) === tail) {
      ipLoginQueues.delete(ipHash);
    }
  }
}

async function verifyOwnerPasswordForIpInternal(
  password: string,
  ipHash: string
): Promise<PasswordVerifyResult> {
  const db = getSupabaseAdmin();

  const { data: rl } = await db
    .from('auth_rate_limits')
    .select('failed_attempts, locked_until')
    .eq('ip_hash', ipHash)
    .maybeSingle();

  if (rl?.locked_until) {
    const lockedUntilMs = Date.parse(rl.locked_until);
    if (lockedUntilMs > Date.now()) {
      const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      return { ok: false, status: 429, error: 'RATE_LIMITED', retryAfterSeconds };
    }
  }

  const { data: owner, error: ownerErr } = await db
    .from('owner_auth')
    .select('password_hash, session_epoch')
    .eq('id', 1)
    .maybeSingle();

  if (ownerErr || !owner) {
    return { ok: false, status: 500, error: 'INTERNAL_ERROR' };
  }

  if (!(await verifyPasswordScryptAsync(password, owner.password_hash))) {
    const fail = await dbRpc.recordAuthFailure(ipHash);
    if (fail.retry_after_seconds > 0) {
      return {
        ok: false,
        status: 429,
        error: 'RATE_LIMITED',
        retryAfterSeconds: fail.retry_after_seconds,
      };
    }
    return { ok: false, status: 401, error: 'UNAUTHORIZED' };
  }

  await dbRpc.clearAuthFailures(ipHash);
  return { ok: true, sessionEpoch: owner.session_epoch };
}
