import { getSupabaseAdmin } from '@/server/db/supabase';

export type LedgerFilter =
  | 'all'
  | 'toggl'
  | 'timestripe'
  | 'mohasba'
  | 'manual'
  | 'spend'
  | 'audit';

export async function queryLedgerFeed(params: {
  filter?: string | null;
  cursor?: string | null;
  limit?: number;
}): Promise<{ items: unknown[]; nextCursor: string | null }> {
  const db = getSupabaseAdmin();
  const filter = (params.filter || 'all') as LedgerFilter;
  const rawLimit = typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 50;
  const limit = Math.max(1, Math.min(50, Math.trunc(rawLimit)));
  const cursorId = params.cursor ? Number(params.cursor) : null;

  if (filter === 'audit') {
    let q = db
      .from('audit_log')
      .select('*')
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (cursorId && Number.isInteger(cursorId)) {
      q = q.lt('id', cursorId);
    }

    const { data, error } = await q;
    if (error) throw new Error(`Failed to fetch audit_log: ${error.message}`);
    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? String(page[page.length - 1]!.id) : null;

    return {
      items: page.map((r) => ({ ...r, entry_type: 'audit' })),
      nextCursor,
    };
  }

  let q = db
    .from('ledger_entries')
    .select('*')
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (cursorId && Number.isInteger(cursorId)) {
    q = q.lt('id', cursorId);
  }

  if (filter === 'toggl') {
    q = q.in('source', ['toggl', 'quarantine']);
  } else if (filter === 'timestripe' || filter === 'mohasba' || filter === 'manual') {
    q = q.eq('source', filter);
  } else if (filter === 'spend') {
    q = q.in('kind', ['spend_stones', 'buy_bundle', 'unlock_chapter', 'redeem_custom']);
  }

  const { data, error } = await q;
  if (error) throw new Error(`Failed to fetch ledger_entries: ${error.message}`);
  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  // Annotate manual entries with voided status
  const manualIds = page
    .filter((r) => r.source === 'manual' && r.kind === 'earn')
    .map((r) => Number(r.id));

  let voidedSet = new Set<number>();
  if (manualIds.length > 0) {
    const { data: voided } = await db
      .from('voided_manual_entries')
      .select('original_ledger_id')
      .in('original_ledger_id', manualIds);
    voidedSet = new Set((voided ?? []).map((v) => Number(v.original_ledger_id)));
  }

  const nextCursor = hasMore ? String(page[page.length - 1]!.id) : null;
  return {
    items: page.map((r) => ({
      ...r,
      entry_type: 'ledger',
      is_voided: voidedSet.has(Number(r.id)),
    })),
    nextCursor,
  };
}
