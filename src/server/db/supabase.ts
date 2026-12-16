import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '@/server/config/env';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const env = getEnv();
  cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return cachedClient;
}

export function resetSupabaseClientForTests(): void {
  cachedClient = null;
}

export type KeysetPageFetcher<T> = (
  lastCursor: string | number | null,
  pageSize: number
) => Promise<T[]>;

/**
 * Deterministic primary-key keyset paginator.
 * Avoids both PostgREST's default `max-rows = 1000` silent truncation AND
 * HTTP 416 PGRST103 Range errors at exact 1,000-row multiples.
 */
export async function fetchAllByKeyset<T>(
  fetchPage: KeysetPageFetcher<T>,
  extractCursor: (row: T) => string | number,
  pageSize = 1000,
  maxPages = 500
): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | number | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const rows = await fetchPage(cursor, pageSize);
    if (rows.length === 0) break;

    all.push(...rows);
    if (rows.length < pageSize) break;

    const nextCursor = extractCursor(rows[rows.length - 1]!);
    if (nextCursor === null || nextCursor === undefined) {
      throw new Error('fetchAllByKeyset: extractCursor returned null/undefined (orderColumn missing from select?)');
    }
    cursor = nextCursor;
  }

  return all;
}

export async function fetchAllTableRows<T extends Record<string, unknown>>(params: {
  table: string;
  select: string;
  orderColumn: string;
  filters?: Record<string, string | number | boolean>;
  pageSize?: number;
}): Promise<T[]> {
  const db = getSupabaseAdmin();
  const pageSize = params.pageSize ?? 1000;

  return fetchAllByKeyset<T>(
    async (lastCursor, limit) => {
      let query = db
        .from(params.table)
        .select(params.select)
        .order(params.orderColumn, { ascending: true })
        .limit(limit);

      if (params.filters) {
        for (const [col, val] of Object.entries(params.filters)) {
          query = query.eq(col, val);
        }
      }

      if (lastCursor !== null) {
        query = query.gt(params.orderColumn, lastCursor);
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(`Supabase fetchAllTableRows(${params.table}) failed: ${error.message}`);
      }
      return (data ?? []) as unknown as T[];
    },
    (row) => row[params.orderColumn] as string | number,
    pageSize
  );
}
