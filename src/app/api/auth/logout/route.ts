import { z } from 'zod';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import {
  buildClearSessionCookieHeader,
  jsonNoStore,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';

export const dynamic = 'force-dynamic';

const LogoutSchema = z.object({
  allDevices: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  let allDevices = false;
  try {
    const raw = await req.json();
    const parsed = LogoutSchema.safeParse(raw);
    if (parsed.success) allDevices = parsed.data.allDevices;
  } catch {
    // Empty body defaults to single-device logout
  }

  if (allDevices) {
    await dbRpc.revokeAllSessions();
  } else {
    const db = getSupabaseAdmin();
    await db.from('sessions').delete().eq('token_hash', auth.tokenHash);
  }

  return jsonNoStore(
    { ok: true, allDevices },
    200,
    { 'Set-Cookie': buildClearSessionCookieHeader() }
  );
}
