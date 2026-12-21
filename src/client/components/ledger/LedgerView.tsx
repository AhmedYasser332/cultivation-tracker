'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconChevronDown, IconClock, IconTrash } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { LedgerFeedItem } from '@/client/types/bootstrap';
import { formatHmsDuration, formatNumber, formatSignedDelta } from '@/domain/i18n/ar';

type LedgerFilterKey = 'all' | 'toggl' | 'timestripe' | 'mohasba' | 'manual' | 'spend' | 'audit';

const FILTERS: Array<{ id: LedgerFilterKey; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'toggl', label: 'خلوات Toggl' },
  { id: 'timestripe', label: 'Timestripe' },
  { id: 'mohasba', label: 'محاسبة' },
  { id: 'manual', label: 'يدوي' },
  { id: 'spend', label: 'الإنفاق والفتح' },
  { id: 'audit', label: 'سجل التدقيق' },
];

const SOURCE_LABELS: Record<string, string> = {
  toggl: 'Toggl',
  quarantine: 'الحجر الصحي',
  timestripe: 'Timestripe',
  mohasba: 'محاسبة',
  manual: 'يدوي',
  shop: 'المتجر',
  novel_gate: 'بوابة الرواية',
};

export function LedgerView() {
  const { data, isOffline, refreshBootstrap, pushToast } = useCultivation();
  const [filter, setFilter] = useState<LedgerFilterKey>('all');
  const [items, setItems] = useState<LedgerFeedItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [voidTarget, setVoidTarget] = useState<LedgerFeedItem | null>(null);
  const [voiding, setVoiding] = useState(false);

  const loadFeed = useCallback(
    async (targetFilter: LedgerFilterKey, cursor?: string | null) => {
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({ filter: targetFilter, limit: '30' });
        if (cursor) params.set('cursor', cursor);
        const res = await apiFetchJson<{ items: LedgerFeedItem[]; nextCursor: string | null }>(
          `/api/ledger?${params.toString()}`
        );
        setItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
        setNextCursor(res.nextCursor);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر تحميل السجل', 'danger');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ filter, limit: '30' });
    apiFetchJson<{ items: LedgerFeedItem[]; nextCursor: string | null }>(
      `/api/ledger?${params.toString()}`
    )
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setNextCursor(res.nextCursor);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast(err instanceof Error ? err.message : 'تعذر تحميل السجل', 'danger');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter, pushToast]);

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
      await Promise.all([refreshBootstrap(true), loadFeed(filter, null)]);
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

  const wouldCauseDebt =
    voidTarget &&
    data &&
    data.accountState.stone_balance - (voidTarget.stone_delta ?? 0) < 0;

  return (
    <div className="space-y-5">
      {/* 7 Filter Chips */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="تصفية السجل">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-active={active ? 'true' : undefined}
              onClick={() => {
                setLoading(true);
                setFilter(f.id);
              }}
              className="ct-chip-btn tap-target rounded-xl border px-3.5 py-2 text-xs font-semibold"
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Feed */}
      <section
        className="overflow-hidden rounded-2xl border"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        {loading ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
            جارٍ تحميل السجل...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
            لا توجد قيود مطابقة لهذا التصنيف حتى الآن.
          </div>
        ) : (
          <ul
            className="m-0 list-none divide-y p-0"
            style={{ ['--tw-divide-color' as string]: 'var(--hairline)' }}
          >
            {items.map((item) => {
              const isExpanded = expandedId === item.id;
              const isAudit = item.entry_type === 'audit';
              const projects = !isAudit && Array.isArray(item.projects) ? item.projects : [];
              const hasProjects = projects.length > 0;
              const joinedProjectNames = projects.map((p) => p.name).join(' · ');
              const rawTitle = (isAudit ? item.summary : item.title)?.trim() ?? '';
              const hideRedundantTitle =
                !isAudit &&
                hasProjects &&
                (!rawTitle || rawTitle === 'خلوة تركيز' || rawTitle === joinedProjectNames);
              const durationSeconds =
                !isAudit &&
                typeof item.duration_seconds === 'number' &&
                Number.isFinite(item.duration_seconds) &&
                item.duration_seconds > 0
                  ? item.duration_seconds
                  : null;
              const isReconcileDelta = !isAudit && item.kind === 'reconcile_delta';
              const canVoid =
                !isOffline &&
                !isAudit &&
                item.source === 'manual' &&
                item.kind === 'earn' &&
                !item.is_voided;

              return (
                <li key={`${item.entry_type}:${item.id}`} className="ct-row-hover px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            background: 'var(--surface)',
                            color: 'var(--ink-soft)',
                            border: '1px solid var(--hairline)',
                          }}
                        >
                          {isAudit
                            ? item.event_type ?? 'تدقيق'
                            : SOURCE_LABELS[item.source ?? ''] ?? item.source}
                        </span>
                        {!hideRedundantTitle ? (
                          <span className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                            {rawTitle || 'قيد سجل'}
                          </span>
                        ) : null}
                        {hasProjects
                          ? projects.map((proj) => (
                              <span
                                key={proj.project_id}
                                className="inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold"
                                style={{
                                  background: 'var(--surface)',
                                  borderColor: 'var(--hairline-strong)',
                                  color: 'var(--ink)',
                                }}
                              >
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ background: proj.color || 'var(--jade)' }}
                                />
                                <bdi className="truncate">{proj.name}</bdi>
                              </span>
                            ))
                          : null}
                        {durationSeconds !== null ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold"
                            style={{
                              background: 'var(--jade-wash)',
                              borderColor: 'var(--jade-border)',
                              color: 'var(--jade)',
                            }}
                            title="مدة الجلسة"
                          >
                            <IconClock size={12} className="shrink-0" />
                            <bdi dir="ltr" className="tabular">
                              {formatHmsDuration(durationSeconds)}
                            </bdi>
                          </span>
                        ) : null}
                        {isReconcileDelta ? (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              background: 'var(--gold-wash)',
                              color: 'var(--gold)',
                              border: '1px solid var(--gold-border)',
                            }}
                          >
                            تحديث جلسة
                          </span>
                        ) : null}
                        {item.is_voided ? (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              background: 'var(--crimson-wash)',
                              color: 'var(--crimson-text)',
                            }}
                          >
                            ملغى
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                        <bdi dir="ltr" className="tabular">
                          {new Date(item.created_at).toLocaleString('ar-EG-u-nu-latn', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </bdi>
                        {item.effective_date ? (
                          <>
                            {' • '}تاريخ الحساب: <bdi dir="ltr">{item.effective_date}</bdi>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {/* Deltas + Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      {!isAudit ? (
                        <div className="tabular flex flex-wrap items-center gap-2 text-xs font-bold">
                          {(item.qi_delta ?? 0) !== 0 ? (
                            <span
                              style={{
                                color:
                                  (item.qi_delta ?? 0) > 0 ? 'var(--jade)' : 'var(--crimson-text)',
                              }}
                            >
                              <bdi dir="ltr">{formatSignedDelta(item.qi_delta ?? 0, 'Qi')}</bdi>
                            </span>
                          ) : null}
                          {(item.stone_delta ?? 0) !== 0 ? (
                            <span
                              style={{
                                color:
                                  (item.stone_delta ?? 0) > 0 ? 'var(--gold)' : 'var(--crimson-text)',
                              }}
                            >
                              <bdi dir="ltr">{formatSignedDelta(item.stone_delta ?? 0, 'حجر')}</bdi>
                            </span>
                          ) : null}
                          {(item.credit_delta ?? 0) !== 0 ? (
                            <span style={{ color: 'var(--jade)' }}>
                              <bdi dir="ltr">{formatSignedDelta(item.credit_delta ?? 0, 'رصيد')}</bdi>
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {canVoid ? (
                        <button
                          type="button"
                          onClick={() => setVoidTarget(item)}
                          className="tap-target inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                          style={{
                            borderColor: 'var(--crimson-border)',
                            background: 'var(--crimson-wash)',
                            color: 'var(--crimson-text)',
                          }}
                        >
                          <IconTrash size={13} />
                          <span>إلغاء</span>
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        aria-expanded={isExpanded}
                        aria-label="عرض تفاصيل الحساب"
                        className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border"
                      >
                        <IconChevronDown
                          size={15}
                          style={{
                            transform: isExpanded ? 'rotate(180deg)' : 'none',
                            transition: 'transform 150ms ease',
                          }}
                        />
                      </button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <pre
                      dir="ltr"
                      className="mt-3 overflow-x-auto rounded-xl border p-3 text-xs"
                      style={{
                        background: 'var(--surface)',
                        borderColor: 'var(--hairline)',
                        color: 'var(--ink-soft)',
                      }}
                    >
                      {JSON.stringify(
                        isAudit ? item.details_json ?? {} : item.metadata_json ?? {},
                        null,
                        2
                      )}
                    </pre>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {nextCursor ? (
          <div className="border-t p-4 text-center" style={{ borderColor: 'var(--hairline)' }}>
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => loadFeed(filter, nextCursor)}
              className="ct-surface-btn tap-target rounded-xl border px-5 py-2 text-xs font-semibold"
            >
              {loadingMore ? 'جارٍ التحميل...' : 'تحميل المزيد'}
            </button>
          </div>
        ) : null}
      </section>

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
