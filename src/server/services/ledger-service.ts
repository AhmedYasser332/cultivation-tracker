import { getSupabaseAdmin } from '@/server/db/supabase';
import { assertPublicZeroLeak, maskedTitles } from '@/domain/public-privacy';
import { normalizeWard } from '@/domain/shop/effects';

export function maskInnerBalance(r: Record<string,unknown>) {
  return {
    id:r.id, created_at:r.created_at, effective_date:r.effective_date, entry_type:'ledger',
    source:'tribulation', kind:'inner_balance', external_id:null, metadata_json:{},
    title:typeof r.title==='string' && maskedTitles.has(r.title) ? r.title : 'توازن داخلي',
    qi_delta:Number(r.qi_delta), stone_delta:Number(r.stone_delta), credit_delta:0,
    essence_delta:Number(r.essence_delta), contribution_delta:Number(r.contribution_delta), committed_delta:0,
  };
}

export type LedgerFilter =
  | 'all'
  | 'toggl'
  | 'timestripe'
  | 'mohasba'
  | 'manual'
  | 'sect'
  | 'tribulation'
  | 'spend'
  | 'audit';

export interface LedgerProjectRef {
  project_id: number;
  name: string;
  color: string | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseLeadingEntryId(blockKey: string): number | null {
  const prefix = blockKey.split('#')[0]?.trim() ?? '';
  if (!/^\d+$/.test(prefix)) return null;
  const num = Number(prefix);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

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
      items: page.flatMap((r) => {
        if (/vault|relapse|inner_?demon|habit|streak|crisis|wound|covenant|whisper/i.test(r.event_type)) return [];
        const normalized = normalizeWard(r.payload_json ?? {}, 'out');
        try { assertPublicZeroLeak(normalized); } catch { return []; }
        return [{ id: r.id, created_at: r.created_at, event_type: r.event_type, details_json: normalized, entry_type: 'audit' }];
      }),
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
  } else if (
    filter === 'timestripe' ||
    filter === 'mohasba' ||
    filter === 'manual' ||
    filter === 'sect' ||
    filter === 'tribulation'
  ) {
    q = q.eq('source', filter);
  } else if (filter === 'spend') {
    q = q
      .in('kind', [
        'spend_stones',
        'buy_bundle',
        'unlock_chapter',
        'redeem_custom',
        'buy_pavilion_item',
        'shop_exchange',
        'world_action',
      ])
      .or('metadata_json->>inventory_use.is.null,metadata_json->>inventory_use.neq.true');
  }

  const { data, error } = await q;
  if (error) throw new Error(`Failed to fetch ledger_entries: ${error.message}`);
  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  // Annotate manual entries with voided status + enrich session duration & Toggl projects in batch
  const manualIds = page
    .filter((r) => r.source === 'manual' && r.kind === 'earn')
    .map((r) => Number(r.id));

  const blockKeySet = new Set<string>();
  const directEntryIdSet = new Set<number>();
  for (const r of page) {
    if (r.kind === 'inner_balance') continue;
    const meta = asRecord(r.metadata_json);
    if (typeof meta.block_key === 'string' && meta.block_key.trim().length > 0) {
      blockKeySet.add(meta.block_key.trim());
    }
    const rawEntryId = meta.toggl_entry_id;
    const entryIdNum = typeof rawEntryId === 'number' ? rawEntryId : Number(rawEntryId);
    if (Number.isSafeInteger(entryIdNum) && entryIdNum > 0) {
      directEntryIdSet.add(entryIdNum);
    }
  }

  const blockKeys = Array.from(blockKeySet);
  const needsProjectLookup = blockKeys.length > 0 || directEntryIdSet.size > 0;

  const [voidedRes, blocksRes, projectsRes] = await Promise.all([
    manualIds.length > 0
      ? db
          .from('voided_manual_entries')
          .select('original_ledger_id')
          .in('original_ledger_id', manualIds)
      : Promise.resolve({ data: [] as Array<{ original_ledger_id: number }> }),
    blockKeys.length > 0
      ? db
          .from('seclusion_blocks')
          .select('block_key, constituent_entry_ids, active_seconds')
          .in('block_key', blockKeys)
      : Promise.resolve({
          data: [] as Array<{
            block_key: string;
            constituent_entry_ids: number[] | null;
            active_seconds: number | null;
          }>,
        }),
    needsProjectLookup
      ? db.from('toggl_projects').select('project_id, name, color')
      : Promise.resolve({
          data: [] as Array<{ project_id: number; name: string; color: string | null }>,
        }),
  ]);

  const voidedSet = new Set((voidedRes.data ?? []).map((v) => Number(v.original_ledger_id)));

  const blockByKey = new Map<
    string,
    { constituentEntryIds: number[]; activeSeconds: number | null }
  >();
  const allEntryIds = new Set<number>(directEntryIdSet);
  for (const b of blocksRes.data ?? []) {
    const rawIds: unknown[] = Array.isArray(b.constituent_entry_ids) ? b.constituent_entry_ids : [];
    const ids = rawIds
      .map((id: unknown) => Number(id))
      .filter((id: number) => Number.isSafeInteger(id) && id > 0);
    for (const id of ids) allEntryIds.add(id);
    blockByKey.set(String(b.block_key), {
      constituentEntryIds: ids,
      activeSeconds: typeof b.active_seconds === 'number' ? b.active_seconds : null,
    });
  }
  // Fallback: if a block_key was not found in seclusion_blocks, inspect its leading entry ID
  for (const key of blockKeys) {
    if (!blockByKey.has(key)) {
      const parsed = parseLeadingEntryId(key);
      if (parsed !== null) allEntryIds.add(parsed);
    }
  }

  const projectById = new Map<number, LedgerProjectRef>();
  for (const p of projectsRes.data ?? []) {
    const pid = Number(p.project_id);
    if (Number.isSafeInteger(pid)) {
      projectById.set(pid, {
        project_id: pid,
        name: String(p.name),
        color: p.color ? String(p.color) : null,
      });
    }
  }

  const entryIdsArr = Array.from(allEntryIds);
  const [rawCacheRes, quarantineRes] =
    entryIdsArr.length > 0
      ? await Promise.all([
          db
            .from('toggl_raw_entries_cache')
            .select('toggl_entry_id, project_id, duration_sec')
            .in('toggl_entry_id', entryIdsArr),
          db
            .from('toggl_quarantine')
            .select('toggl_entry_id, project_id, capped_duration_sec, raw_duration_sec')
            .in('toggl_entry_id', entryIdsArr),
        ])
      : [
          {
            data: [] as Array<{
              toggl_entry_id: number;
              project_id: number | null;
              duration_sec: number | null;
            }>,
          },
          {
            data: [] as Array<{
              toggl_entry_id: number;
              project_id: number | null;
              capped_duration_sec: number | null;
              raw_duration_sec: number | null;
            }>,
          },
        ];

  const entryProjectById = new Map<number, number>();
  const entryDurationById = new Map<number, number>();
  for (const qRow of quarantineRes.data ?? []) {
    const eid = Number(qRow.toggl_entry_id);
    if (qRow.project_id !== null && Number.isSafeInteger(Number(qRow.project_id))) {
      entryProjectById.set(eid, Number(qRow.project_id));
    }
    const dur = qRow.capped_duration_sec ?? qRow.raw_duration_sec;
    if (typeof dur === 'number' && Number.isFinite(dur) && dur > 0) {
      entryDurationById.set(eid, Math.round(dur));
    }
  }
  for (const rawRow of rawCacheRes.data ?? []) {
    const eid = Number(rawRow.toggl_entry_id);
    if (rawRow.project_id !== null && Number.isSafeInteger(Number(rawRow.project_id))) {
      entryProjectById.set(eid, Number(rawRow.project_id));
    }
    if (
      typeof rawRow.duration_sec === 'number' &&
      Number.isFinite(rawRow.duration_sec) &&
      rawRow.duration_sec > 0
    ) {
      entryDurationById.set(eid, Math.round(rawRow.duration_sec));
    }
  }

  const nextCursor = hasMore ? String(page[page.length - 1]!.id) : null;
  return {
    items: page.map((r) => {
      if (r.kind === 'inner_balance') return maskInnerBalance(r);
      const meta = asRecord(r.metadata_json);
      const blockKey = typeof meta.block_key === 'string' ? meta.block_key.trim() : '';
      const block = blockKey ? blockByKey.get(blockKey) : undefined;

      const rowEntryIds: number[] = [];
      if (block && block.constituentEntryIds.length > 0) {
        rowEntryIds.push(...block.constituentEntryIds);
      } else if (blockKey) {
        const fallbackId = parseLeadingEntryId(blockKey);
        if (fallbackId !== null) rowEntryIds.push(fallbackId);
      }
      const directId =
        typeof meta.toggl_entry_id === 'number'
          ? meta.toggl_entry_id
          : Number(meta.toggl_entry_id);
      if (Number.isSafeInteger(directId) && directId > 0 && !rowEntryIds.includes(directId)) {
        rowEntryIds.push(directId);
      }

      // Resolve deduplicated project refs
      const seenProjects = new Set<number>();
      const projects: LedgerProjectRef[] = [];
      for (const eid of rowEntryIds) {
        const pid = entryProjectById.get(eid);
        if (pid !== undefined && !seenProjects.has(pid)) {
          seenProjects.add(pid);
          const ref = projectById.get(pid);
          if (ref) projects.push(ref);
        }
      }

      // Resolve exact duration_seconds
      let durationSeconds: number | null = null;
      if (
        typeof meta.active_seconds === 'number' &&
        Number.isFinite(meta.active_seconds) &&
        meta.active_seconds > 0
      ) {
        durationSeconds = Math.round(meta.active_seconds);
      } else if (block && typeof block.activeSeconds === 'number' && block.activeSeconds > 0) {
        durationSeconds = Math.round(block.activeSeconds);
      } else if (
        typeof meta.duration_minutes === 'number' &&
        Number.isFinite(meta.duration_minutes) &&
        meta.duration_minutes > 0
      ) {
        durationSeconds = Math.round(meta.duration_minutes * 60);
      } else if (rowEntryIds.length === 1) {
        const fallbackDur = entryDurationById.get(rowEntryIds[0]!);
        if (fallbackDur !== undefined && fallbackDur > 0) {
          durationSeconds = fallbackDur;
        }
      }

      return {
        ...r,
        entry_type: 'ledger',
        essence_delta:Number(r.essence_delta),contribution_delta:Number(r.contribution_delta),committed_delta:Number(r.committed_delta),
        is_voided: voidedSet.has(Number(r.id)),
        duration_seconds: durationSeconds,
        projects,
      };
    }),
    nextCursor,
  };
}
