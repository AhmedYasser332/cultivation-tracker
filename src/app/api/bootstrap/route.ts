import {normalizeWard} from '@/domain/shop/effects'
import {assertPublicZeroLeak} from '@/domain/public-privacy'
import {rateLimit} from '@/server/security/rate-limit'
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { buildBootstrapSnapshot } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const limited=rateLimit(req,auth.tokenHash,'reads')
  if(limited)return limited
  try {
    const snapshot = normalizeWard(await buildBootstrapSnapshot(),'out');
    assertPublicZeroLeak(snapshot);
    return jsonNoStore(snapshot);
  } catch {
    return jsonNoStore({error:'UNAVAILABLE'},503);
  }
}
