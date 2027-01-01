import { getSupabaseAdmin } from '@/server/db/supabase';
import { assertPublicZeroLeak, maskedTitles } from '@/domain/public-privacy';
import { normalizeWard } from '@/domain/shop/effects';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import type {
  LedgerBreakthroughBanner,
  LedgerDaySummary,
  LedgerFeedItem,
  LedgerFeedResponse,
  LedgerPeriodTotals,
  LedgerProjectRef,
} from '@/domain/ledger-types';
import {
  asRecord,
  fetchLedgerEnrichmentMaps,
  resolveRowProjectsAndDuration,
} from './ledger-enrichment';

export function maskInnerBalance(r: Record<string, unknown>): LedgerFeedItem {
  return {
    id: Number(r.id),
    created_at: String(r.created_at),
    effective_date: r.effective_date ? String(r.effective_date) : String(r.created_at).slice(0, 10),
    entry_type: 'ledger',
    source: 'tribulation',
    kind: 'inner_balance',
    external_id: null,
    metadata_json: {},
    title: typeof r.title === 'string' && maskedTitles.has(r.title) ? r.title : 'توازن داخلي',
    qi_delta: Number(r.qi_delta ?? 0),
    stone_delta: Number(r.stone_delta ?? 0),
    credit_delta: 0,
    essence_delta: Number(r.essence_delta ?? 0),
    contribution_delta: Number(r.contribution_delta ?? 0),
    committed_delta: 0,
    is_voided: false,
    duration_seconds: null,
    projects: [],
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
  | 'shop'
  | 'novel_gate'
  | 'inner_balance'
  | 'audit';

export type LedgerDirectionFilter = 'all' | 'earn' | 'spend';
export type LedgerResourceFilter = 'all' | 'qi' | 'stones' | 'essence' | 'contribution';

export interface LedgerQueryParams {
  filter?: string | null;
  sources?: string[] | null;
  direction?: string | null;
  resource?: string | null;
  projectId?: number | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  search?: string | null;
  breakthroughOnly?: boolean;
  cursor?: string | null;
  limit?: number;
  dayLimit?: number | null;
}

const SPEND_KINDS = new Set([
  'spend_stones', 'buy_bundle', 'unlock_chapter', 'redeem_custom',
  'buy_pavilion_item', 'shop_exchange', 'world_action',
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function prevCalendarDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function toLocalDate(isoTs: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(isoTs));
  } catch {
    return isoTs.slice(0, 10);
  }
}

export type ParsedLedgerCursor =
  | { kind: 'day'; date: string }
  | { kind: 'row'; date: string | null; id: number };

export function parseCompositeCursor(cursor: string | null | undefined): ParsedLedgerCursor | null {
  if (!cursor) return null;
  if (cursor.startsWith('day:')) {
    const d = cursor.slice(4);
    return ISO_DATE_RE.test(d) ? { kind: 'day', date: d } : null;
  }
  if (cursor.includes('|')) {
    const [d, rawId] = cursor.split('|');
    const id = Number(rawId);
    if (d && ISO_DATE_RE.test(d) && Number.isInteger(id) && id > 0) return { kind: 'row', date: d, id };
    return null;
  }
  const id = Number(cursor);
  return Number.isInteger(id) && id > 0 ? { kind: 'row', date: null, id } : null;
}

/**
 * Slices descending-sorted ledger items into whole local calendar days (C12 lossless pagination).
 * Never splits a calendar day unless a single day alone exceeds `maxItems` (falling back to row cursor).
 * When `dbRowCapHit` is true and the oldest fetched day may be truncated by the SQL fetch cap,
 * drops that incomplete boundary day (when >1 day exists) and sets `hasMore = true` so no rows are lost.
 */
export function sliceByWholeDays(
  items: readonly LedgerFeedItem[],
  dayLimit: number,
  dbRowCapHit = false,
  maxItems = 1200
): { page: LedgerFeedItem[]; hasMore: boolean; nextCursor: string | null } {
  if (items.length === 0) return { page: [], hasMore: false, nextCursor: null };

  const groups: Array<{ date: string; rows: LedgerFeedItem[] }> = [];
  for (const it of items) {
    const d = it.effective_date ?? it.created_at.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.date === d) last.rows.push(it);
    else groups.push({ date: d, rows: [it] });
  }

  // If the SQL fetch cap was hit and we don't already have > dayLimit groups,
  // the final group's tail may be incomplete — drop it when >1 group exists so we never skip rows.
  let usableGroups = groups;
  let truncatedByCap = false;
  if (dbRowCapHit && groups.length <= dayLimit && groups.length > 1) {
    usableGroups = groups.slice(0, -1);
    truncatedByCap = true;
  }

  const page: LedgerFeedItem[] = [];
  let daysTaken = 0;
  let hitSingleDayOverflow = false;
  for (const g of usableGroups) {
    if (daysTaken >= dayLimit) break;
    if (page.length > 0 && page.length + g.rows.length > maxItems) break;
    if (page.length === 0 && g.rows.length > maxItems) {
      page.push(...g.rows.slice(0, maxItems));
      hitSingleDayOverflow = true;
      daysTaken = 1;
      break;
    }
    page.push(...g.rows);
    daysTaken += 1;
  }

  if (hitSingleDayOverflow) {
    const lastRow = page[page.length - 1]!;
    return {
      page,
      hasMore: true,
      nextCursor: `${lastRow.effective_date ?? ''}|${lastRow.id}`,
    };
  }

  const hasMore = daysTaken < usableGroups.length || truncatedByCap || (dbRowCapHit && groups.length === 1);
  const lastDate = page.length > 0 ? (page[page.length - 1]!.effective_date ?? page[page.length - 1]!.created_at.slice(0, 10)) : null;
  if (hasMore && dbRowCapHit && groups.length === 1) {
    const lastRow = page[page.length - 1]!;
    return {
      page,
      hasMore: true,
      nextCursor: `${lastRow.effective_date ?? ''}|${lastRow.id}`,
    };
  }
  return {
    page,
    hasMore,
    nextCursor: hasMore && lastDate ? `day:${lastDate}` : null,
  };
}

function realmGapForRank(rank: number, thresholds: Map<number, number>, pacingScale: number): number {
  const clamped = Math.max(1, Math.min(38, Math.trunc(rank)));
  const a = thresholds.get(clamped) ?? CANONICAL_REALMS[clamped - 1]!.base_qi_threshold;
  const b = thresholds.get(clamped + 1) ?? CANONICAL_REALMS[clamped]!.base_qi_threshold;
  return Math.max(1, Math.round(b * pacingScale) - Math.round(a * pacingScale));
}

function matchesSourceFilter(item: LedgerFeedItem, sources: Set<string>): boolean {
  if (sources.size === 0 || sources.has('all')) return true;
  if (sources.has('inner_balance') && item.kind === 'inner_balance') return true;
  if (sources.has('toggl') && (item.source === 'toggl' || item.source === 'quarantine')) return true;
  if (sources.has('timestripe') && item.source === 'timestripe') return true;
  if (sources.has('mohasba') && item.source === 'mohasba') return true;
  if (sources.has('manual') && item.source === 'manual') return true;
  if (sources.has('sect') && item.source === 'sect') return true;
  if (sources.has('tribulation') && item.source === 'tribulation' && item.kind !== 'inner_balance') return true;
  if (sources.has('shop') && item.source === 'shop') return true;
  if (sources.has('novel_gate') && item.source === 'novel_gate') return true;
  if (sources.has('spend')) {
    const meta = asRecord(item.metadata_json);
    const isInventoryUse = meta.inventory_use === true || meta.inventory_use === 'true';
    if (item.kind && SPEND_KINDS.has(item.kind) && !isInventoryUse) return true;
  }
  return false;
}

function matchesDirection(item: LedgerFeedItem, direction: LedgerDirectionFilter): boolean {
  if (direction === 'all') return true;
  const qi = item.qi_delta ?? 0;
  const st = item.stone_delta ?? 0;
  const es = item.essence_delta ?? 0;
  const co = (item.contribution_delta ?? 0) - (item.committed_delta ?? 0);
  return direction === 'earn' ? (qi > 0 || st > 0 || es > 0 || co > 0) : (qi < 0 || st < 0 || es < 0 || co < 0);
}

function matchesResource(item: LedgerFeedItem, resource: LedgerResourceFilter): boolean {
  if (resource === 'all') return true;
  if (resource === 'qi') return (item.qi_delta ?? 0) !== 0;
  if (resource === 'stones') return (item.stone_delta ?? 0) !== 0;
  if (resource === 'essence') return (item.essence_delta ?? 0) !== 0;
  return (item.contribution_delta ?? 0) !== 0 || (item.committed_delta ?? 0) !== 0;
}

function matchesSearch(item: LedgerFeedItem, needle: string): boolean {
  if (!needle) return true;
  const q = needle.toLowerCase();
  if (item.entry_type === 'audit') {
    return (item.event_type ?? '').toLowerCase().includes(q) || (item.summary ?? '').toLowerCase().includes(q);
  }
  // Search ONLY sanitized public fields (never raw private metadata; effective_date is public & zero-leak safe)
  if ((item.title ?? '').toLowerCase().includes(q)) return true;
  if ((item.effective_date ?? '').toLowerCase().includes(q)) return true;
  if (item.kind === 'inner_balance') return false;
  if ((item.source ?? '').toLowerCase().includes(q)) return true;
  return Array.isArray(item.projects) && item.projects.some((p) => p.name.toLowerCase().includes(q));
}

function emptyPeriodTotals(): LedgerPeriodTotals {
  return {
    qi_in: 0, qi_out: 0, qi_net: 0, stones_in: 0, stones_out: 0, stones_net: 0,
    essence_net: 0, contribution_net: 0, focus_seconds: 0, entry_count: 0, day_count: 0, breakthrough_count: 0,
  };
}

export async function queryLedgerFeed(params: LedgerQueryParams): Promise<LedgerFeedResponse> {
  const db = getSupabaseAdmin();
  const limit = Math.max(1, Math.min(100, Math.trunc(Number.isFinite(params.limit) ? Number(params.limit) : 40)));
  const dayLimit =
    params.dayLimit != null && Number.isFinite(params.dayLimit)
      ? Math.max(1, Math.min(60, Math.trunc(params.dayLimit)))
      : null;

  const sourceList = (params.sources ?? []).map((s) => s.trim()).filter(Boolean);
  if (sourceList.length === 0 && params.filter && params.filter !== 'all') sourceList.push(params.filter.trim());
  const sources = new Set(sourceList);
  const isAuditOnly = sources.size === 1 && sources.has('audit');

  const direction: LedgerDirectionFilter =
    params.direction === 'earn' || params.direction === 'spend' ? params.direction : 'all';
  const resource: LedgerResourceFilter =
    params.resource === 'qi' || params.resource === 'stones' || params.resource === 'essence' || params.resource === 'contribution'
      ? params.resource
      : 'all';
  const projectId = typeof params.projectId === 'number' && Number.isSafeInteger(params.projectId) && params.projectId > 0
    ? params.projectId : null;
  const dateFrom = params.dateFrom && ISO_DATE_RE.test(params.dateFrom) ? params.dateFrom : null;
  const dateTo = params.dateTo && ISO_DATE_RE.test(params.dateTo) ? params.dateTo : null;
  const search = (params.search ?? '').trim();
  const breakthroughOnly = Boolean(params.breakthroughOnly);
  const parsedCursor = parseCompositeCursor(params.cursor);

  const [projectsRes, settingsRes, realmsRes] = await Promise.all([
    db.from('toggl_projects').select('project_id, name, color').order('name', { ascending: true }),
    db.from('settings_versions').select('version_num, effective_from, config_json').order('version_num', { ascending: false }),
    db.from('realm_definitions').select('rank, base_qi_threshold'),
  ]);
  if (projectsRes.error) throw new Error(`Failed to fetch toggl_projects: ${projectsRes.error.message}`);
  if (settingsRes.error) throw new Error(`Failed to fetch settings_versions: ${settingsRes.error.message}`);
  if (realmsRes.error) throw new Error(`Failed to fetch realm_definitions: ${realmsRes.error.message}`);

  const availableProjects: LedgerProjectRef[] = (projectsRes.data ?? [])
    .map((p) => ({ project_id: Number(p.project_id), name: String(p.name), color: p.color ? String(p.color) : null }))
    .filter((p) => Number.isSafeInteger(p.project_id));
  const projectById = new Map(availableProjects.map((p) => [p.project_id, p]));

  const settingsRows = settingsRes.data ?? [];
  const latestConfig = asRecord(settingsRows[0]?.config_json);
  const timeZone = typeof asRecord(latestConfig.account).iana_timezone === 'string'
    ? String(asRecord(latestConfig.account).iana_timezone) : 'Africa/Cairo';
  const thresholdMap = new Map((realmsRes.data ?? []).map((r) => [Number(r.rank), Number(r.base_qi_threshold)]));

  if (isAuditOnly) {
    const sanitizedAudit: LedgerFeedItem[] = [];
    let lastAuditId: number | null = parsedCursor?.kind === 'row' ? parsedCursor.id : null;
    const upperDay = parsedCursor?.kind === 'day' ? parsedCursor.date : null;
    const maxAuditChunks = 6;
    let auditCapHit = false;
    const desiredCount = dayLimit !== null ? 500 : limit + 1;

    for (let chunk = 0; chunk < maxAuditChunks; chunk++) {
      let auditQ = db.from('audit_log').select('*').order('id', { ascending: false }).limit(250);
      if (lastAuditId !== null) auditQ = auditQ.lt('id', lastAuditId);
      if (dateTo) auditQ = auditQ.lte('created_at', `${dateTo}T23:59:59.999Z`);
      const { data, error } = await auditQ;
      if (error) throw new Error(`Failed to fetch audit_log: ${error.message}`);
      const batch = data ?? [];
      if (batch.length === 0) break;
      lastAuditId = Number(batch[batch.length - 1]!.id);
      for (const r of batch) {
        if (/vault|relapse|inner_?demon|habit|streak|crisis|wound|covenant|whisper/i.test(String(r.event_type ?? ''))) continue;
        const normalized = normalizeWard(r.payload_json ?? {}, 'out');
        try { assertPublicZeroLeak(normalized); } catch { continue; }
        const localDay = toLocalDate(String(r.created_at), timeZone);
        if (upperDay && localDay >= upperDay) continue;
        if (dateFrom && localDay < dateFrom) continue;
        if (dateTo && localDay > dateTo) continue;
        const item: LedgerFeedItem = {
          id: Number(r.id), created_at: String(r.created_at), effective_date: localDay,
          event_type: String(r.event_type ?? 'audit'), summary: String(r.event_type ?? 'تدقيق'),
          details_json: normalized as Record<string, unknown>, entry_type: 'audit',
        };
        if (matchesSearch(item, search)) sanitizedAudit.push(item);
      }
      if (batch.length < 250) break;
      if (dayLimit !== null) {
        const distinctDays = new Set(sanitizedAudit.map((x) => x.effective_date ?? '')).size;
        if (distinctDays > dayLimit) break;
      } else if (sanitizedAudit.length >= desiredCount) {
        break;
      }
      if (chunk === maxAuditChunks - 1) auditCapHit = true;
    }

    const sliced =
      dayLimit !== null
        ? sliceByWholeDays(sanitizedAudit, dayLimit, auditCapHit)
        : {
            page: sanitizedAudit.slice(0, limit),
            hasMore: sanitizedAudit.length > limit,
            nextCursor: sanitizedAudit.length > limit ? String(sanitizedAudit[limit - 1]!.id) : null,
          };

    const resp: LedgerFeedResponse = {
      items: sliced.page, breakthroughs: [], daySummaries: [],
      periodTotals: { ...emptyPeriodTotals(), entry_count: sanitizedAudit.length },
      availableProjects, nextCursor: sliced.nextCursor,
    };
    assertPublicZeroLeak(resp);
    return resp;
  }

  // Include prevCalendarDate(dateFrom) in DB fetch so day-over-day comparison works on "اليوم"/"7 أيام"/"30 يوم".
  // Keyset-chunk reads (C12) until we gather enough distinct calendar days or exhaust DB (up to 4,000 raw rows).
  const fetchFromDate = dateFrom ? prevCalendarDate(dateFrom) : null;
  const CHUNK_SIZE = 500;
  const MAX_CHUNKS = dayLimit !== null ? 8 : 3;
  const rawRows: Array<Record<string, unknown>> = [];
  let dbRowCapHit = false;
  let chunkUpperDate: string | null =
    parsedCursor?.kind === 'day'
      ? prevCalendarDate(parsedCursor.date)
      : parsedCursor?.kind === 'row' && parsedCursor.date
        ? parsedCursor.date
        : dateTo;
  let chunkUpperId: number | null = parsedCursor?.kind === 'row' ? parsedCursor.id : null;

  const btPromise = db.from('breakthrough_chronicle').select('*').order('reached_at', { ascending: false }).limit(200);
  const distinctFetchedDates = new Set<string>();

  for (let chunk = 0; chunk < MAX_CHUNKS; chunk++) {
    let q = db
      .from('ledger_entries')
      .select('*')
      .order('effective_date', { ascending: false })
      .order('id', { ascending: false })
      .limit(CHUNK_SIZE);
    if (fetchFromDate) q = q.gte('effective_date', fetchFromDate);
    if (dateTo && (!chunkUpperDate || dateTo < chunkUpperDate)) q = q.lte('effective_date', dateTo);
    if (chunkUpperDate && chunkUpperId !== null) {
      q = q.or(`effective_date.lt.${chunkUpperDate},and(effective_date.eq.${chunkUpperDate},id.lt.${chunkUpperId})`);
    } else if (chunkUpperDate) {
      q = q.lte('effective_date', chunkUpperDate);
    }
    const { data, error } = await q;
    if (error) throw new Error(`Failed to fetch ledger_entries: ${error.message}`);
    const batch = (data ?? []) as Array<Record<string, unknown>>;
    if (batch.length === 0) break;
    rawRows.push(...batch);
    for (const r of batch) {
      const d = r.effective_date ? String(r.effective_date) : String(r.created_at ?? '').slice(0, 10);
      if (d) distinctFetchedDates.add(d);
    }
    const tail = batch[batch.length - 1]!;
    chunkUpperDate = tail.effective_date ? String(tail.effective_date) : String(tail.created_at ?? '').slice(0, 10);
    chunkUpperId = Number(tail.id);

    if (batch.length < CHUNK_SIZE) break;
    // If no client-side filters are active and we already have > dayLimit + 1 distinct dates (including lookback), stop early
    const noPostFilters =
      sources.size === 0 && direction === 'all' && resource === 'all' && projectId === null && !breakthroughOnly && !search;
    if (dayLimit !== null && noPostFilters && distinctFetchedDates.size >= dayLimit + 2) {
      dbRowCapHit = true;
      break;
    }
    if (dayLimit === null && rawRows.length >= 1500) {
      dbRowCapHit = true;
      break;
    }
    if (chunk === MAX_CHUNKS - 1) dbRowCapHit = true;
  }

  const btRes = await btPromise;
  if (btRes.error) throw new Error(`Failed to fetch breakthrough_chronicle: ${btRes.error.message}`);
  const enrichMaps = await fetchLedgerEnrichmentMaps(db, rawRows);

  const pacingAt = (isoTs: string): number => {
    const ts = Date.parse(isoTs);
    for (const s of settingsRows) {
      if (Date.parse(String(s.effective_from)) <= ts) {
        const sc = Number(asRecord(asRecord(s.config_json).progression).realm_pacing_scale);
        if (Number.isFinite(sc) && sc > 0) return sc;
      }
    }
    const oldest = settingsRows[settingsRows.length - 1];
    const fallback = Number(asRecord(asRecord(oldest?.config_json).progression).realm_pacing_scale);
    return Number.isFinite(fallback) && fallback > 0 ? fallback : 1;
  };

  const allBreakthroughs: LedgerBreakthroughBanner[] = (btRes.data ?? []).map((b) => {
    const reachedAt = String(b.reached_at);
    const scale = pacingAt(reachedAt);
    const fromRank = Number(b.from_rank);
    const toRank = Number(b.to_rank);
    const fromGap = realmGapForRank(fromRank, thresholdMap, scale);
    const toGap = realmGapForRank(toRank, thresholdMap, scale);
    return {
      id: Number(b.id), from_rank: fromRank, to_rank: toRank,
      realm_name_ar: String(b.realm_name_ar ?? ''), realm_name_en: String(b.realm_name_en ?? ''),
      tier: String(b.tier ?? ''), reached_at: reachedAt, local_date: toLocalDate(reachedAt, timeZone),
      from_gap: fromGap, to_gap: toGap,
      gap_change_pct: fromGap > 0 ? Math.round(((toGap - fromGap) / fromGap) * 1000) / 10 : 0,
      cumulative_qi_at: Number(b.cumulative_qi_at ?? 0),
    };
  });
  const btDates = new Set(allBreakthroughs.map((b) => b.local_date));

  const sanitizedAll: LedgerFeedItem[] = rawRows.map((r) => {
    if (r.kind === 'inner_balance') return maskInnerBalance(r);
    const meta = normalizeWard(asRecord(r.metadata_json), 'out') as Record<string, unknown>;
    const { projects, durationSeconds } = resolveRowProjectsAndDuration(meta, enrichMaps, projectById);
    return {
      id: Number(r.id),
      created_at: String(r.created_at),
      effective_date: r.effective_date ? String(r.effective_date) : toLocalDate(String(r.created_at), timeZone),
      entry_type: 'ledger',
      source: r.source as LedgerFeedItem['source'],
      kind: r.kind as LedgerFeedItem['kind'],
      title: typeof r.title === 'string' ? r.title : '',
      qi_delta: Number(r.qi_delta ?? 0),
      stone_delta: Number(r.stone_delta ?? 0),
      credit_delta: Number(r.credit_delta ?? 0),
      essence_delta: Number(r.essence_delta ?? 0),
      contribution_delta: Number(r.contribution_delta ?? 0),
      committed_delta: Number(r.committed_delta ?? 0),
      metadata_json: meta,
      is_voided: enrichMaps.voidedSet.has(Number(r.id)),
      duration_seconds: durationSeconds,
      projects,
    };
  });

  // Apply non-date filters first so the lookback day (prevCalendarDate(dateFrom)) uses identical filter semantics
  const filteredWithLookback = sanitizedAll.filter((item) => {
    if (!matchesSourceFilter(item, sources)) return false;
    if (!matchesDirection(item, direction)) return false;
    if (!matchesResource(item, resource)) return false;
    if (projectId !== null && !(item.projects ?? []).some((p) => p.project_id === projectId)) return false;
    if (breakthroughOnly && !btDates.has(item.effective_date ?? '')) return false;
    if (!matchesSearch(item, search)) return false;
    return true;
  });

  // Track preceding-day Qi net across filteredWithLookback (including the 1-day lookback before dateFrom)
  const qiNetByDate = new Map<string, number>();
  for (const it of filteredWithLookback) {
    const d = it.effective_date ?? it.created_at.slice(0, 10);
    qiNetByDate.set(d, (qiNetByDate.get(d) ?? 0) + (it.qi_delta ?? 0));
  }

  const filtered = dateFrom
    ? filteredWithLookback.filter((it) => (it.effective_date ?? '') >= dateFrom)
    : filteredWithLookback;

  filtered.sort((a, b) => {
    const da = a.effective_date ?? '';
    const dbDate = b.effective_date ?? '';
    return da !== dbDate ? (da < dbDate ? 1 : -1) : b.id - a.id;
  });

  const dayMap = new Map<string, LedgerDaySummary>();
  const periodTotals = emptyPeriodTotals();
  for (const item of filtered) {
    const day = item.effective_date ?? item.created_at.slice(0, 10);
    let s = dayMap.get(day);
    if (!s) {
      s = {
        effective_date: day, qi_in: 0, qi_out: 0, qi_net: 0, stones_in: 0, stones_out: 0, stones_net: 0,
        essence_net: 0, contribution_net: 0, focus_seconds: 0, entry_count: 0,
        prev_day_date: null, prev_day_qi_net: null, qi_delta_pct_vs_prev: null, has_breakthrough: btDates.has(day),
      };
      dayMap.set(day, s);
    }
    const q = item.qi_delta ?? 0;
    const st = item.stone_delta ?? 0;
    const es = item.essence_delta ?? 0;
    const co = (item.contribution_delta ?? 0) - (item.committed_delta ?? 0);
    const dur = item.duration_seconds ?? 0;
    s.qi_in += Math.max(0, q); s.qi_out += Math.max(0, -q); s.qi_net += q;
    s.stones_in += Math.max(0, st); s.stones_out += Math.max(0, -st); s.stones_net += st;
    s.essence_net += es; s.contribution_net += co; s.focus_seconds += dur; s.entry_count += 1;

    periodTotals.qi_in += Math.max(0, q); periodTotals.qi_out += Math.max(0, -q); periodTotals.qi_net += q;
    periodTotals.stones_in += Math.max(0, st); periodTotals.stones_out += Math.max(0, -st); periodTotals.stones_net += st;
    periodTotals.essence_net += es; periodTotals.contribution_net += co; periodTotals.focus_seconds += dur;
    periodTotals.entry_count += 1;
  }

  const daySummaries = Array.from(dayMap.values()).sort((a, b) => (a.effective_date < b.effective_date ? 1 : -1));
  for (const s of daySummaries) {
    const prevDate = prevCalendarDate(s.effective_date);
    if (qiNetByDate.has(prevDate)) {
      const prevQi = qiNetByDate.get(prevDate)!;
      s.prev_day_date = prevDate;
      s.prev_day_qi_net = prevQi;
      if (prevQi > 0) s.qi_delta_pct_vs_prev = Math.round(((s.qi_net - prevQi) / prevQi) * 100);
    }
  }

  const afterCursor = parsedCursor
    ? filtered.filter((it) => {
        const d = it.effective_date ?? '';
        if (parsedCursor.kind === 'day') return d < parsedCursor.date;
        if (parsedCursor.date) return d < parsedCursor.date || (d === parsedCursor.date && it.id < parsedCursor.id);
        return it.id < parsedCursor.id;
      })
    : filtered;

  let page: LedgerFeedItem[];
  let nextCursor: string | null;
  if (dayLimit !== null) {
    const sliced = sliceByWholeDays(afterCursor, dayLimit, dbRowCapHit);
    page = sliced.page;
    nextCursor = sliced.nextCursor;
  } else {
    const hasMore = afterCursor.length > limit;
    page = hasMore ? afterCursor.slice(0, limit) : afterCursor;
    const lastItem = page[page.length - 1];
    nextCursor = hasMore && lastItem ? `${lastItem.effective_date ?? ''}|${lastItem.id}` : null;
  }

  const visibleDates = new Set(page.map((p) => p.effective_date ?? ''));
  const minVisible = page.length > 0 ? page[page.length - 1]!.effective_date ?? '' : dateFrom ?? '';
  const maxVisible = page.length > 0 ? page[0]!.effective_date ?? '' : dateTo ?? '9999-12-31';

  const visibleBreakthroughs = allBreakthroughs.filter((bt) => {
    if (dateFrom && bt.local_date < dateFrom) return false;
    if (dateTo && bt.local_date > dateTo) return false;
    if (page.length === 0) return breakthroughOnly;
    return visibleDates.has(bt.local_date) || (bt.local_date >= minVisible && bt.local_date <= maxVisible);
  });

  periodTotals.day_count = daySummaries.length;
  periodTotals.breakthrough_count = allBreakthroughs.filter((bt) => {
    if (dateFrom && bt.local_date < dateFrom) return false;
    if (dateTo && bt.local_date > dateTo) return false;
    return dayMap.has(bt.local_date) || breakthroughOnly;
  }).length;

  const response: LedgerFeedResponse = {
    items: page,
    breakthroughs: visibleBreakthroughs,
    daySummaries: daySummaries.filter((s) => visibleDates.has(s.effective_date)),
    periodTotals,
    availableProjects,
    nextCursor,
  };
  assertPublicZeroLeak(response);
  return response;
}
