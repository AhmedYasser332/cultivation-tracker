'use client';

import type { LedgerFeedItem } from '@/client/types/bootstrap';
import type { LedgerDayBucket } from '@/domain/ledger-breakdown';
import { IconChevronDown, IconClock } from '@/client/components/icons';
import { LedgerBreakthroughCard } from '@/client/components/ledger/LedgerBreakthroughCard';
import { LedgerEntryRow } from '@/client/components/ledger/LedgerEntryRow';
import { formatHmsDuration, formatNumber, formatSignedDelta } from '@/domain/i18n/ar';

function formatDayHeading(isoDate: string): string {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y!, m! - 1, d!)));
  } catch {
    return isoDate;
  }
}

function relativeDayTag(isoDate: string, todayIso?: string): string | null {
  if (!todayIso) return null;
  if (isoDate === todayIso) return 'اليوم';
  const [y, m, d] = todayIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - 1);
  if (isoDate === dt.toISOString().slice(0, 10)) return 'أمس';
  return null;
}

export function LedgerDayGroup({
  bucket,
  todayIso,
  isOpen,
  onToggleOpen,
  expandedItemKey,
  onToggleItem,
  isOffline,
  onVoid,
}: {
  bucket: LedgerDayBucket;
  todayIso?: string;
  isOpen: boolean;
  onToggleOpen: () => void;
  expandedItemKey: string | null;
  onToggleItem: (key: string) => void;
  isOffline: boolean;
  onVoid: (item: LedgerFeedItem) => void;
}) {
  const { date, items, breakthroughs, summary } = bucket;
  const relTag = relativeDayTag(date, todayIso);
  const deltaPct = summary.qi_delta_pct_vs_prev;

  return (
    <section
      className="overflow-hidden rounded-2xl border"
      style={{
        background: 'var(--surface-lift)',
        borderColor: breakthroughs.length > 0 ? 'var(--gold-border)' : 'var(--hairline)',
      }}
    >
      {/* Day Header */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex w-full flex-col gap-2 px-4 py-3.5 text-start sm:flex-row sm:items-center sm:justify-between sm:px-5"
        style={{ background: 'var(--surface)' }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-sm font-bold sm:text-base" style={{ color: 'var(--ink)' }}>
              {formatDayHeading(date)}
            </h3>
            {relTag && (
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                {relTag}
              </span>
            )}
            {breakthroughs.length > 0 && (
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
              >
                ⚡ يوم اختراق
              </span>
            )}
            <span className="tabular text-xs" style={{ color: 'var(--ink-muted)' }}>
              <bdi dir="ltr">{date}</bdi> · {formatNumber(summary.entry_count)} قيد
            </span>
          </div>

          {deltaPct !== null && (
            <div className="tabular mt-1 text-[11px] font-semibold" style={{ color: deltaPct >= 0 ? 'var(--jade)' : 'var(--crimson-text)' }}>
              <bdi dir="ltr">{deltaPct >= 0 ? `↑ +${deltaPct}%` : `↓ ${deltaPct}%`}</bdi>{' '}
              تشي مقارنة باليوم السابق (<bdi dir="ltr">{formatNumber(summary.prev_day_qi_net ?? 0)} Qi</bdi>)
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {summary.focus_seconds > 0 && (
            <span
              className="tabular inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <IconClock size={12} />
              <bdi dir="ltr">{formatHmsDuration(summary.focus_seconds)}</bdi>
            </span>
          )}

          {summary.qi_net !== 0 && (
            <span
              className="tabular rounded-lg px-2 py-1 text-xs font-bold"
              style={{
                background: summary.qi_net > 0 ? 'var(--jade-wash)' : 'var(--crimson-wash)',
                color: summary.qi_net > 0 ? 'var(--jade)' : 'var(--crimson-text)',
              }}
            >
              <bdi dir="ltr">{formatSignedDelta(summary.qi_net, 'Qi')}</bdi>
            </span>
          )}

          {summary.stones_net !== 0 && (
            <span
              className="tabular rounded-lg px-2 py-1 text-xs font-bold"
              style={{
                background: summary.stones_net > 0 ? 'var(--gold-wash)' : 'var(--crimson-wash)',
                color: summary.stones_net > 0 ? 'var(--gold)' : 'var(--crimson-text)',
              }}
            >
              <bdi dir="ltr">
                {summary.stones_net > 0 ? `+${formatNumber(summary.stones_net)}` : formatNumber(summary.stones_net)}
              </bdi>{' '}
              حجر
            </span>
          )}

          {summary.essence_net !== 0 && (
            <span
              className="tabular rounded-lg px-2 py-1 text-xs font-bold"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              <bdi dir="ltr">
                {summary.essence_net > 0 ? `+${formatNumber(summary.essence_net)}` : formatNumber(summary.essence_net)}
              </bdi>{' '}
              جوهر
            </span>
          )}

          <IconChevronDown
            size={16}
            style={{
              color: 'var(--ink-muted)',
              transform: isOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 150ms ease',
            }}
          />
        </div>
      </button>

      {/* Day Body */}
      {isOpen && (
        <div className="border-t" style={{ borderColor: 'var(--hairline)' }}>
          {breakthroughs.length > 0 && (
            <div className="space-y-2 p-3.5 sm:px-5">
              {breakthroughs.map((bt) => (
                <LedgerBreakthroughCard key={bt.id} bt={bt} />
              ))}
            </div>
          )}

          {items.length > 0 ? (
            <ul
              className="m-0 list-none divide-y p-0"
              style={{ ['--tw-divide-color' as string]: 'var(--hairline)' }}
            >
              {items.map((item) => {
                const key = `${item.entry_type}:${item.id}`;
                return (
                  <LedgerEntryRow
                    key={key}
                    item={item}
                    isExpanded={expandedItemKey === key}
                    onToggleExpand={() => onToggleItem(key)}
                    isOffline={isOffline}
                    onVoid={onVoid}
                  />
                );
              })}
            </ul>
          ) : (
            <div className="px-4 py-3 text-xs" style={{ color: 'var(--ink-muted)' }}>
              لا توجد قيود أخرى مطابقة للفلاتر في هذا اليوم.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
