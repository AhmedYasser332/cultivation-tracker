import { jsonNoStore, requireGateSecret } from '@/server/security/auth';
import { authorizeNovelChapter, verifyNovelSessionEpoch } from '@/server/services/gate-service';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const epoch = await verifyNovelSessionEpoch(req);
  if (!epoch.ok) return jsonNoStore({ error: epoch.error }, epoch.status);

  const { slug, id } = await context.params;
  const chapterId = Number(id);
  const res = await authorizeNovelChapter(slug, chapterId);
  return jsonNoStore(res.body, res.status);
}
