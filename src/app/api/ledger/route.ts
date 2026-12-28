import {normalizeWard} from '@/domain/shop/effects'
import {rateLimit} from '@/server/security/rate-limit'
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { queryLedgerFeed } from '@/server/services/ledger-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const limited=rateLimit(req,auth.tokenHash,'reads')
  if(limited)return limited
    const url = new URL(req.url);
  const filter = url.searchParams.get('filter');
  const cursor = url.searchParams.get('cursor');
  const limitParam = url.searchParams.get('limit');
  const limit = limitParam ? Number(limitParam) : 50;

  const feed = await queryLedgerFeed({
    filter,
    cursor,
    limit: Number.isFinite(limit) ? limit : 50,
  });
  return jsonNoStore(normalizeWard(feed,'out'), 200);
}
