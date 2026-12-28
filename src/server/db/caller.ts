import { getSupabaseAdmin } from '@/server/db/supabase';

export interface RpcStatusBody<T = Record<string, unknown>> {
  status: number;
  body: T;
}

export async function callRpc<T>(fnName: string, args: Record<string, unknown> = {}, idemKey?: string): Promise<T> {
  const db = getSupabaseAdmin();
  const request = db.rpc(fnName, args);
  if (idemKey) request.setHeader('Idempotency-Key', idemKey);
  const { data, error } = await request;
  if (error) {
    throw new Error(`RPC ${fnName} failed: ${error.message}`);
  }
  return data as T;
}
