import type { SupabaseClient } from '@supabase/supabase-js';
import type { LedgerProjectRef } from '@/domain/ledger-types';

const CHUNK_SIZE = 100;

function chunkArray<T>(arr: readonly T[], size = CHUNK_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parseLeadingEntryId(blockKey: string): number | null {
  const prefix = blockKey.split('#')[0]?.trim() ?? '';
  if (!/^\d+$/.test(prefix)) return null;
  const num = Number(prefix);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function blockKeyFor(meta: Record<string, unknown>) {
  if (typeof meta.block_key === 'string') return meta.block_key.trim();
  return meta.late === true && meta.entry_id ? 'quarantine:' + meta.entry_id : '';
}

interface FocusBlock {
  constituentEntryIds: number[];
  activeSeconds: number | null;
  active: boolean;
  date: string;
}

export interface LedgerEnrichmentMaps {
  voidedSet: Set<number>;
  blockByKey: Map<string, FocusBlock>;
  entryProjectById: Map<number, number>;
  entryDurationById: Map<number, number>;
}

/**
 * Fetches manual-void, seclusion_blocks, toggl_raw_entries_cache, and toggl_quarantine
 * metadata in <=100-item chunks with explicit error checking (avoids PostgREST 414 URI Too Long).
 */
export async function fetchLedgerEnrichmentMaps(
  db: SupabaseClient,
  rawRows: ReadonlyArray<Record<string, unknown>>
): Promise<LedgerEnrichmentMaps> {
  const manualIds: number[] = [];
  const blockKeySet = new Set<string>();
  const directEntryIdSet = new Set<number>();

  for (const r of rawRows) {
    if (r.kind === 'inner_balance') continue;
    if (r.source === 'manual' && r.kind === 'earn') manualIds.push(Number(r.id));
    const meta = asRecord(r.metadata_json);
    const blockKey = blockKeyFor(meta);
    if (blockKey) blockKeySet.add(blockKey);
    const rawEntryId = meta.toggl_entry_id;
    const entryIdNum = typeof rawEntryId === 'number' ? rawEntryId : Number(rawEntryId);
    if (Number.isSafeInteger(entryIdNum) && entryIdNum > 0) {
      directEntryIdSet.add(entryIdNum);
    }
  }

  const voidedSet = new Set<number>();
  for (const chunk of chunkArray(manualIds)) {
    const { data, error } = await db
      .from('voided_manual_entries')
      .select('original_ledger_id')
      .in('original_ledger_id', chunk);
    if (error) throw new Error(`Failed to fetch voided_manual_entries: ${error.message}`);
    for (const v of data ?? []) voidedSet.add(Number(v.original_ledger_id));
  }

  const blockKeys = Array.from(blockKeySet);
  const blockByKey = new Map<string, FocusBlock>();
  const allEntryIds = new Set<number>(directEntryIdSet);

  for (const chunk of chunkArray(blockKeys)) {
    const { data, error } = await db
      .from('seclusion_blocks')
      .select('block_key, constituent_entry_ids, active_seconds, is_active, effective_date')
      .in('block_key', chunk);
    if (error) throw new Error(`Failed to fetch seclusion_blocks: ${error.message}`);
    for (const b of data ?? []) {
      const rawIds: unknown[] = Array.isArray(b.constituent_entry_ids) ? b.constituent_entry_ids : [];
      const ids = rawIds.map((id) => Number(id)).filter((id) => Number.isSafeInteger(id) && id > 0);
      for (const id of ids) allEntryIds.add(id);
      blockByKey.set(String(b.block_key), {
        active: b.is_active === true, date: String(b.effective_date),
        constituentEntryIds: ids,
        activeSeconds: typeof b.active_seconds === 'number' ? b.active_seconds : null,
      });
    }
  }

  for (const key of blockKeys) {
    if (!blockByKey.has(key)) {
      const parsed = parseLeadingEntryId(key);
      if (parsed !== null) allEntryIds.add(parsed);
    }
  }

  const entryProjectById = new Map<number, number>();
  const entryDurationById = new Map<number, number>();

  for (const chunk of chunkArray(Array.from(allEntryIds))) {
    const [rawRes, qRes] = await Promise.all([
      db.from('toggl_raw_entries_cache').select('toggl_entry_id, project_id, duration_sec').in('toggl_entry_id', chunk),
      db.from('toggl_quarantine').select('toggl_entry_id, project_id, capped_duration_sec, raw_duration_sec').in('toggl_entry_id', chunk),
    ]);
    if (rawRes.error) throw new Error(`Failed to fetch toggl_raw_entries_cache: ${rawRes.error.message}`);
    if (qRes.error) throw new Error(`Failed to fetch toggl_quarantine: ${qRes.error.message}`);

    for (const qRow of qRes.data ?? []) {
      const eid = Number(qRow.toggl_entry_id);
      if (qRow.project_id !== null && Number.isSafeInteger(Number(qRow.project_id))) {
        entryProjectById.set(eid, Number(qRow.project_id));
      }
      const dur = qRow.capped_duration_sec ?? qRow.raw_duration_sec;
      if (typeof dur === 'number' && Number.isFinite(dur) && dur > 0) {
        entryDurationById.set(eid, Math.round(dur));
      }
    }
    for (const rawRow of rawRes.data ?? []) {
      const eid = Number(rawRow.toggl_entry_id);
      if (rawRow.project_id !== null && Number.isSafeInteger(Number(rawRow.project_id))) {
        entryProjectById.set(eid, Number(rawRow.project_id));
      }
      if (typeof rawRow.duration_sec === 'number' && Number.isFinite(rawRow.duration_sec) && rawRow.duration_sec > 0) {
        entryDurationById.set(eid, Math.round(rawRow.duration_sec));
      }
    }
  }

  return { voidedSet, blockByKey, entryProjectById, entryDurationById };
}

export function resolveRowProjectsAndDuration(
  meta: Record<string, unknown>,
  maps: LedgerEnrichmentMaps,
  projectById: Map<number, LedgerProjectRef>
): { projects: LedgerProjectRef[]; durationSeconds: number | null } {
  const blockKey = blockKeyFor(meta);
  const block = blockKey ? maps.blockByKey.get(blockKey) : undefined;

  const rowEntryIds: number[] = [];
  if (block && block.constituentEntryIds.length > 0) {
    rowEntryIds.push(...block.constituentEntryIds);
  } else if (blockKey) {
    const fallbackId = parseLeadingEntryId(blockKey);
    if (fallbackId !== null) rowEntryIds.push(fallbackId);
  }
  const directId = typeof meta.toggl_entry_id === 'number' ? meta.toggl_entry_id : Number(meta.toggl_entry_id);
  if (Number.isSafeInteger(directId) && directId > 0 && !rowEntryIds.includes(directId)) {
    rowEntryIds.push(directId);
  }

  const seenProjects = new Set<number>();
  const projects: LedgerProjectRef[] = [];
  for (const eid of rowEntryIds) {
    const pid = maps.entryProjectById.get(eid);
    if (pid !== undefined && !seenProjects.has(pid)) {
      seenProjects.add(pid);
      const ref = projectById.get(pid);
      if (ref) projects.push(ref);
    }
  }

  let durationSeconds: number | null = null;
  if (typeof meta.active_seconds === 'number' && Number.isFinite(meta.active_seconds) && meta.active_seconds > 0) {
    durationSeconds = Math.round(meta.active_seconds);
  } else if (block && typeof block.activeSeconds === 'number' && block.activeSeconds > 0) {
    durationSeconds = Math.round(block.activeSeconds);
  } else if (typeof meta.duration_minutes === 'number' && Number.isFinite(meta.duration_minutes) && meta.duration_minutes > 0) {
    durationSeconds = Math.round(meta.duration_minutes * 60);
  } else if (rowEntryIds.length === 1) {
    const fallbackDur = maps.entryDurationById.get(rowEntryIds[0]!);
    if (fallbackDur !== undefined && fallbackDur > 0) durationSeconds = fallbackDur;
  }

  return { projects, durationSeconds };
}

/** Only the original earn can represent a block. Adjustment metadata is historical. */
export function focusSeconds(
  item: import('@/domain/ledger-types').LedgerFeedItem,
  maps: LedgerEnrichmentMaps,
  counted: Set<string>
): number {
  if (item.kind !== 'earn' || item.is_voided) return 0;
  const meta = item.metadata_json ?? {};
  if (item.source === 'manual' && meta.mode === 'focus') {
    return typeof meta.duration_minutes === 'number' ? Math.max(0, Math.round(meta.duration_minutes * 60)) : 0;
  }
  const key = blockKeyFor(meta);
  const block = maps.blockByKey.get(key);
  if (!block?.active || block.date !== item.effective_date || counted.has(key)) return 0;
  counted.add(key);
  return Math.max(0, block.activeSeconds ?? 0);
}
