import {ownerAction} from '@/server/security/owner-action'
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { createCustomReward, listCustomRewards } from '@/server/services/shop-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const items = await listCustomRewards();
  return jsonNoStore({ items }, 200);
}

export const POST=(req:Request)=>ownerAction(req,'composer',createCustomReward)
