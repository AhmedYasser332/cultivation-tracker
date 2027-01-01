import { jsonNoStore, requireGateSecret, requireIdempotencyKey } from '@/server/security/auth';
import { gateUnlockChapter, verifyNovelSessionEpoch } from '@/server/services/gate-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const epoch = await verifyNovelSessionEpoch(req);
  if (!epoch.ok) return jsonNoStore({ error: epoch.error }, epoch.status);

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { slug, id } = await context.params;
  const chapterId = Number(id);
  const res = await gateUnlockChapter({
    rawBody: req.body ? await req.json().catch(() => null) : undefined,
    novelSlug: slug,
    chapterId,
    idemKey: idem.key,
  });
  return jsonNoStore(res.body, res.status);
}
