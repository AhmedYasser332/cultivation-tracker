import { normalizeWard } from '@/domain/shop/effects';
import { rateLimit } from '@/server/security/rate-limit';
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { queryLedgerFeed } from '@/server/services/ledger-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const limited = rateLimit(req, auth.tokenHash, 'reads');
  if (limited) return limited;

  const url = new URL(req.url);
  const filter = url.searchParams.get('filter');
  const sourcesParam = url.searchParams.get('sources');
  const sources = sourcesParam
    ? sourcesParam.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  const direction = url.searchParams.get('direction');
  const resource = url.searchParams.get('resource');
  const projectIdParam = url.searchParams.get('projectId');
  const projectId = projectIdParam ? Number(projectIdParam) : null;
  const dateFrom = url.searchParams.get('dateFrom');
  const dateTo = url.searchParams.get('dateTo');
  const search = url.searchParams.get('search');
  const breakthroughOnly = url.searchParams.get('breakthroughOnly') === 'true';
  const cursor = url.searchParams.get('cursor');
  const limitParam = url.searchParams.get('limit');
  const limit = limitParam ? Number(limitParam) : 40;
  const dayLimitParam = url.searchParams.get('dayLimit');
  const dayLimit = dayLimitParam ? Number(dayLimitParam) : null;

  const feed = await queryLedgerFeed({
    filter,
    sources,
    direction,
    resource,
    projectId: projectId !== null && Number.isSafeInteger(projectId) ? projectId : null,
    dateFrom,
    dateTo,
    search,
    breakthroughOnly,
    cursor,
    limit: Number.isFinite(limit) ? limit : 40,
    dayLimit: dayLimit !== null && Number.isFinite(dayLimit) ? dayLimit : null,
  });

  return jsonNoStore(normalizeWard(feed, 'out'), 200);
}
