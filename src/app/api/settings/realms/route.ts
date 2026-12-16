import { z } from 'zod';
import { RealmDefinitionSchema } from '@/domain/validation';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { replaceRealmsValidated } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('realm_definitions')
    .select('*')
    .order('rank', { ascending: true });

  if (error) {
    return jsonNoStore({ error: 'INTERNAL_ERROR' }, 500);
  }

  return jsonNoStore({ realms: data ?? [] }, 200);
}

const PutRealmsSchema = z.object({
  realms: z.array(RealmDefinitionSchema).length(39),
});

export async function PUT(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const parsed = PutRealmsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: 'VALIDATION_ERROR', issues: parsed.error.issues }, 400);
  }

  const res = await replaceRealmsValidated(parsed.data.realms);
  return jsonNoStore(res.body, res.status);
}
