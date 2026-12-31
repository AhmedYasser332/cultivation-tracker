'use client';

import type { LedgerFeedItem } from '@/client/types/bootstrap';
import { IconChevronDown, IconClock, IconTrash } from '@/client/components/icons';
import { BalanceDeltaRow } from '@/client/components/ledger/BalanceDeltaRow';
import { describeLedgerEntryBreakdown } from '@/domain/ledger-breakdown';
import { formatHmsDuration } from '@/domain/i18n/ar';

const SOURCE_LABELS: Record<string, string> = {
  toggl: 'Toggl',
  quarantine: 'الحجر الصحي',
  timestripe: 'Timestripe',
  mohasba: 'محاسبة',
  sect: 'الطائفة',
  tribulation: 'محنة التقصير',
  manual: 'يدوي',
  shop: 'المتجر',
  novel_gate: 'بوابة الرواية',
};

export function LedgerEntryRow({
  item,
  isExpanded,
  onToggleExpand,
  isOffline,
  onVoid,
}: {
  item: LedgerFeedItem;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isOffline: boolean;
  onVoid: (item: LedgerFeedItem) => void;
}) {
  const isAudit = item.entry_type === 'audit';
  const isMaskedBalance = !isAudit && item.kind === 'inner_balance';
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

  const badgeLabel = isAudit
    ? item.event_type ?? 'تدقيق'
    : isMaskedBalance
      ? 'توازن داخلي'
      : SOURCE_LABELS[item.source ?? ''] ?? item.source ?? 'سجل';

  const breakdown = isExpanded ? describeLedgerEntryBreakdown(item) : [];
  const timeStr = new Date(item.created_at).toLocaleTimeString('ar-EG-u-nu-latn', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <li className="ct-row-hover px-3.5 py-3 sm:px-5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
              style={{
                background: 'var(--surface)',
                color: 'var(--ink-soft)',
                border: '1px solid var(--hairline)',
              }}
            >
              {badgeLabel}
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

          <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            <bdi dir="rtl" className="tabular">
              {timeStr}
            </bdi>
            {item.effective_date ? (
              <>
                {' · '}تاريخ الحساب: <bdi dir="ltr">{item.effective_date}</bdi>
              </>
            ) : null}
          </div>
        </div>

        {/* Deltas + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {!isAudit ? <BalanceDeltaRow item={item} /> : null}

          {canVoid ? (
            <button
              type="button"
              onClick={() => onVoid(item)}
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
            onClick={onToggleExpand}
            aria-expanded={isExpanded}
            aria-label="عرض تفاصيل الحساب"
            className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border px-2"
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
        <div
          className="mt-3 space-y-2.5 rounded-xl border p-3"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {breakdown.map((line, idx) => (
              <div
                key={`${line.label}:${idx}`}
                className="rounded-lg border px-2.5 py-2 text-xs"
                style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
              >
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  {line.label}
                </div>
                <div
                  className="tabular mt-0.5 font-semibold"
                  style={{
                    color:
                      line.tone === 'jade'
                        ? 'var(--jade)'
                        : line.tone === 'gold'
                          ? 'var(--gold)'
                          : line.tone === 'crimson'
                            ? 'var(--crimson-text)'
                            : 'var(--ink)',
                  }}
                >
                  <bdi dir={line.ltr ? 'ltr' : 'rtl'}>{line.value}</bdi>
                </div>
              </div>
            ))}
          </div>

          {!isMaskedBalance ? (
            <details className="text-xs">
              <summary className="cursor-pointer select-none font-semibold" style={{ color: 'var(--ink-muted)' }}>
                البيانات الخام (JSON)
              </summary>
              <pre
                dir="ltr"
                className="mt-2 overflow-x-auto rounded-lg border p-2.5 text-[11px]"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline)',
                  color: 'var(--ink-soft)',
                }}
              >
                {JSON.stringify(isAudit ? item.details_json ?? {} : item.metadata_json ?? {}, null, 2)}
              </pre>
            </details>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
