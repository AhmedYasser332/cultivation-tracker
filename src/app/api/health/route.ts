import { jsonNoStore } from '@/server/security/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  return jsonNoStore({ ok: true });
}
