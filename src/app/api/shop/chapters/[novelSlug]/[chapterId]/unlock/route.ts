import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { unlockNovelChapter } from '@/server/services/shop-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ novelSlug: string; chapterId: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { novelSlug, chapterId } = await context.params;
  const parsedId = Number(chapterId);
  const res = await unlockNovelChapter({
    rawBody: await req.json().catch(() => null),
    novelSlug,
    chapterId: parsedId,
    idemKey: idem.key,
    route: `/api/shop/chapters/${novelSlug}/${parsedId}/unlock`,
  });
  return jsonNoStore(res.body, res.status);
}
