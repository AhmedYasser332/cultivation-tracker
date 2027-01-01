'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import {
  INITIAL_LEDGER_FILTERS,
  LedgerFilterBar,
  type LedgerFilterState,
} from '@/client/components/ledger/LedgerFilterBar';
import { LedgerSummaryStrip } from '@/client/components/ledger/LedgerSummaryStrip';
import { LedgerDayGroup } from '@/client/components/ledger/LedgerDayGroup';
import { useCultivation } from '@/client/store/cultivation-provider';
import type {
  LedgerBreakthroughBanner,
  LedgerDaySummary,
  LedgerFeedItem,
  LedgerFeedResponse,
  LedgerPeriodTotals,
  LedgerProjectRef,
} from '@/client/types/bootstrap';
import { groupLedgerByDay } from '@/domain/ledger-breakdown';
import { formatNumber } from '@/domain/i18n/ar';

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function resolveDateRange(filters: LedgerFilterState, todayIso: string): { from?: string; to?: string } {
  if (filters.datePreset === 'today') return { from: todayIso, to: todayIso };
  if (filters.datePreset === '7d') return { from: addDaysIso(todayIso, -6), to: todayIso };
  if (filters.datePreset === '30d') return { from: addDaysIso(todayIso, -29), to: todayIso };
  if (filters.datePreset === 'month') return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
  if (filters.datePreset === 'custom') {
    return {
      from: filters.dateFrom || undefined,
      to: filters.dateTo || undefined,
    };
  }
  return {};
}

function buildLedgerParams(
  filters: LedgerFilterState,
  debouncedSearch: string,
  todayIso: string,
  cursor?: string | null
): URLSearchParams {
  const params = new URLSearchParams({ dayLimit: '15' });
  if (filters.sources.length > 0) params.set('sources', filters.sources.join(','));
  if (filters.direction !== 'all') params.set('direction', filters.direction);
  if (filters.resource !== 'all') params.set('resource', filters.resource);
  if (filters.projectId !== null) params.set('projectId', String(filters.projectId));
  if (filters.breakthroughOnly) params.set('breakthroughOnly', 'true');
  const dates = resolveDateRange(filters, todayIso);
  if (dates.from) params.set('dateFrom', dates.from);
  if (dates.to) params.set('dateTo', dates.to);
  if (debouncedSearch) params.set('search', debouncedSearch);
  if (cursor) params.set('cursor', cursor);
  return params;
}

export function LedgerView() {
  const { data, isOffline, refreshBootstrap, pushToast } = useCultivation();
  const todayIso = data?.todayIso ?? new Date().toISOString().slice(0, 10);

  const [filters, setFilters] = useState<LedgerFilterState>(INITIAL_LEDGER_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [items, setItems] = useState<LedgerFeedItem[]>([]);
  const [breakthroughs, setBreakthroughs] = useState<LedgerBreakthroughBanner[]>([]);
  const [daySummaries, setDaySummaries] = useState<LedgerDaySummary[]>([]);
  const [periodTotals, setPeriodTotals] = useState<LedgerPeriodTotals | null>(null);
  const [availableProjects, setAvailableProjects] = useState<LedgerProjectRef[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedItemKey, setExpandedItemKey] = useState<string | null>(null);
  const [dayOpenOverrides, setDayOpenOverrides] = useState<Record<string, boolean>>({});
  const [expandAllState, setExpandAllState] = useState<boolean | null>(null);
  const [voidTarget, setVoidTarget] = useState<LedgerFeedItem | null>(null);
  const [voiding, setVoiding] = useState(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(filters.search.trim()), 250);
    return () => clearTimeout(t);
  }, [filters.search]);

  const queryKey = useMemo(
    () => buildLedgerParams(filters, debouncedSearch, todayIso, null).toString(),
    [filters, debouncedSearch, todayIso]
  );

  const loading = loadedQueryKey !== queryKey;

  const loadFeed = useCallback(
    async (cursor?: string | null) => {
      const reqId = ++reqIdRef.current;
      if (cursor) setLoadingMore(true);
      try {
        const params = buildLedgerParams(filters, debouncedSearch, todayIso, cursor);
        const res = await apiFetchJson<LedgerFeedResponse>(`/api/ledger?${params.toString()}`);
        if (reqId !== reqIdRef.current) return;
        if (cursor) {
          setItems((prev) => {
            const seen = new Set(prev.map((x) => `${x.entry_type}:${x.id}`));
            return [...prev, ...res.items.filter((x) => !seen.has(`${x.entry_type}:${x.id}`))];
          });
          setBreakthroughs((prev) =>
            Array.from(new Map([...prev, ...res.breakthroughs].map((b) => [b.id, b])).values())
          );
          setDaySummaries((prev) =>
            Array.from(
              new Map([...prev, ...res.daySummaries].map((s) => [s.effective_date, s])).values()
            )
          );
        } else {
          setItems(res.items);
          setBreakthroughs(res.breakthroughs);
          setDaySummaries(res.daySummaries);
          setDayOpenOverrides({});
          setExpandAllState(null);
          setLoadedQueryKey(queryKey);
        }
        setPeriodTotals(res.periodTotals);
        setAvailableProjects(res.availableProjects);
        setNextCursor(res.nextCursor);
      } catch (err) {
        if (reqId === reqIdRef.current) {
          pushToast(err instanceof Error ? err.message : 'تعذر تحميل السجل', 'danger');
        }
      } finally {
        if (reqId === reqIdRef.current) setLoadingMore(false);
      }
    },
    [filters, debouncedSearch, todayIso, pushToast, queryKey]
  );

  useEffect(() => {
    const reqId = ++reqIdRef.current;
    apiFetchJson<LedgerFeedResponse>(`/api/ledger?${queryKey}`)
      .then((res) => {
        if (reqId !== reqIdRef.current) return;
        setItems(res.items);
        setBreakthroughs(res.breakthroughs);
        setDaySummaries(res.daySummaries);
        setPeriodTotals(res.periodTotals);
        setAvailableProjects(res.availableProjects);
        setNextCursor(res.nextCursor);
        setDayOpenOverrides({});
        setExpandAllState(null);
      })
      .catch((err) => {
        if (reqId !== reqIdRef.current) return;
        pushToast(err instanceof Error ? err.message : 'تعذر تحميل السجل', 'danger');
      })
      .finally(() => {
        if (reqId === reqIdRef.current) setLoadedQueryKey(queryKey);
      });
  }, [queryKey, pushToast]);

  async function confirmVoidManual() {
    if (!voidTarget || voiding) return;
    setVoiding(true);
    try {
      await apiFetchJson(`/api/manual/${voidTarget.id}/void`, {
        method: 'POST',
        idempotencyIntent: `void_manual:${voidTarget.id}`,
      });
      pushToast('تم إلغاء القيد اليدوي وتسجيل قيد عكسي في السجل', 'success');
      setVoidTarget(null);
      await Promise.all([refreshBootstrap(true), loadFeed(null)]);
    } catch (err) {
      if (err instanceof ApiRequestError && err.payload.error === 'ALREADY_VOIDED') {
        pushToast('تم إلغاء هذا القيد مسبقاً', 'warning');
      } else {
        pushToast(err instanceof Error ? err.message : 'تعذر إلغاء القيد', 'danger');
      }
    } finally {
      setVoiding(false);
    }
  }

  const dayBuckets = useMemo(
    () => groupLedgerByDay(items, breakthroughs, daySummaries),
    [items, breakthroughs, daySummaries]
  );

  const isDayOpen = useCallback(
    (date: string, index: number) => {
      if (date in dayOpenOverrides) return Boolean(dayOpenOverrides[date]);
      if (expandAllState !== null) return expandAllState;
      return index < 2;
    },
    [dayOpenOverrides, expandAllState]
  );

  const allExpanded = useMemo(
    () => dayBuckets.length > 0 && dayBuckets.every((b, i) => isDayOpen(b.date, i)),
    [dayBuckets, isDayOpen]
  );

  const allCollapsed = useMemo(
    () => dayBuckets.length > 0 && dayBuckets.every((b, i) => !isDayOpen(b.date, i)),
    [dayBuckets, isDayOpen]
  );

  const handleExpandAll = () => {
    setDayOpenOverrides({});
    setExpandAllState(true);
  };

  const handleCollapseAll = () => {
    setDayOpenOverrides({});
    setExpandAllState(false);
  };

  const isAuditMode = filters.sources.length === 1 && filters.sources[0] === 'audit';

  const wouldCauseDebt =
    voidTarget &&
    data &&
    data.accountState.stone_balance - (voidTarget.stone_delta ?? 0) < 0;

  return (
    <div className="space-y-4">
      <LedgerFilterBar
        filters={filters}
        onChange={setFilters}
        availableProjects={availableProjects}
        allExpanded={allExpanded}
        allCollapsed={allCollapsed}
        onExpandAll={handleExpandAll}
        onCollapseAll={handleCollapseAll}
        showExpandToggle={dayBuckets.length > 1}
      />

      {!isAuditMode && periodTotals && periodTotals.entry_count > 0 && (
        <LedgerSummaryStrip totals={periodTotals} />
      )}

      {loading ? (
        <section
          className="rounded-2xl border p-8 text-center text-sm"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          جارٍ تحميل السجل اليومي...
        </section>
      ) : dayBuckets.length === 0 ? (
        <section
          className="rounded-2xl border p-8 text-center text-sm"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          لا توجد قيود مطابقة للفلاتر الحالية.
        </section>
      ) : (
        <div className="space-y-3.5">
          {dayBuckets.map((bucket, idx) => (
            <LedgerDayGroup
              key={bucket.date}
              bucket={bucket}
              todayIso={todayIso}
              isOpen={isDayOpen(bucket.date, idx)}
              onToggleOpen={() =>
                setDayOpenOverrides((prev) => ({
                  ...prev,
                  [bucket.date]: !isDayOpen(bucket.date, idx),
                }))
              }
              expandedItemKey={expandedItemKey}
              onToggleItem={(key) =>
                setExpandedItemKey((prev) => (prev === key ? null : key))
              }
              isOffline={isOffline}
              onVoid={setVoidTarget}
            />
          ))}
        </div>
      )}

      {nextCursor ? (
        <div className="pt-1 text-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadFeed(nextCursor)}
            className="ct-surface-btn tap-target rounded-xl border px-6 py-2.5 text-xs font-semibold"
          >
            {loadingMore ? 'جارٍ تحميل 15 يومًا أقدم...' : 'تحميل 15 يومًا أقدم'}
          </button>
        </div>
      ) : null}

      {/* Single-Use Manual Void Confirmation Dialog */}
      <AppDialog
        open={voidTarget !== null}
        onClose={() => setVoidTarget(null)}
        title="تأكيد إلغاء القيد اليدوي"
        subtitle="السجل محمي ضد الحذف؛ سيتم تسجيل قيد عكسي جديد يخصم التشي والأحجار المكتسبة من هذا الإدخال."
        footer={
          <>
            <button
              type="button"
              onClick={() => setVoidTarget(null)}
              className="tap-target rounded-xl border px-4 py-2 text-sm"
              style={{
                borderColor: 'var(--hairline-strong)',
                background: 'var(--surface-lift)',
                color: 'var(--ink)',
              }}
            >
              تراجع
            </button>
            <button
              type="button"
              disabled={voiding}
              onClick={confirmVoidManual}
              className="tap-target rounded-xl px-4 py-2 text-sm font-semibold"
              style={{ background: 'var(--crimson)', color: '#FFFFFF' }}
            >
              {voiding ? 'جارٍ الإلغاء...' : 'تأكيد الإلغاء النهائي'}
            </button>
          </>
        }
      >
        {voidTarget ? (
          <div className="space-y-3 text-sm">
            <div>
              <strong>العنوان:</strong> {voidTarget.title}
            </div>
            <div className="tabular">
              سيتم خصم{' '}
              <strong>
                <bdi dir="ltr">{formatNumber(voidTarget.qi_delta ?? 0)} Qi</bdi>
              </strong>{' '}
              و{' '}
              <strong>
                <bdi dir="ltr">{formatNumber(voidTarget.stone_delta ?? 0)}</bdi> حجر روحي
              </strong>
              .
            </div>
            {wouldCauseDebt ? (
              <div
                className="flex items-start gap-2 rounded-xl border p-3 text-xs"
                style={{
                  background: 'var(--crimson-wash)',
                  borderColor: 'var(--crimson-border)',
                }}
              >
                <IconAlert size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
                <span>
                  تنبيه: سيصبح رصيد الأحجار الروحية سالباً (دين تسوية) وسيُوقف الشراء والفتح حتى تسدده.
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </AppDialog>
    </div>
  );
}
