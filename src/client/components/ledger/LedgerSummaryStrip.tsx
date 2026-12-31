'use client';

import type { LedgerPeriodTotals } from '@/client/types/bootstrap';
import { formatHmsDuration, formatNumber, formatSignedDelta } from '@/domain/i18n/ar';

export function LedgerSummaryStrip({ totals }: { totals: LedgerPeriodTotals }) {
  const cards = [
    {
      label: 'صافي التشي',
      value: formatSignedDelta(totals.qi_net, 'Qi'),
      sub: `دخل +${formatNumber(totals.qi_in)} · خصم -${formatNumber(totals.qi_out)}`,
      tone: totals.qi_net >= 0 ? 'var(--jade)' : 'var(--crimson-text)',
      ltr: true,
    },
    {
      label: 'صافي الأحجار',
      value: `${totals.stones_net >= 0 ? '+' : ''}${formatNumber(totals.stones_net)}`,
      sub: `دخل +${formatNumber(totals.stones_in)} · إنفاق -${formatNumber(totals.stones_out)}`,
      tone: totals.stones_net >= 0 ? 'var(--gold)' : 'var(--crimson-text)',
      ltr: true,
    },
    {
      label: 'جوهر العالم',
      value: `${totals.essence_net >= 0 ? '+' : ''}${formatNumber(totals.essence_net)}`,
      sub: `مساهمة ${totals.contribution_net >= 0 ? '+' : ''}${formatNumber(totals.contribution_net)}`,
      tone: 'var(--jade)',
      ltr: true,
    },
    {
      label: 'إجمالي الخلوات',
      value: totals.focus_seconds > 0 ? formatHmsDuration(totals.focus_seconds) : '00:00:00',
      sub: `${formatNumber(totals.day_count)} يوم · ${formatNumber(totals.entry_count)} قيد${
        totals.breakthrough_count > 0 ? ` · ${totals.breakthrough_count} اختراق` : ''
      }`,
      tone: 'var(--ink)',
      ltr: true,
    },
  ];

  return (
    <section
      aria-label="ملخص الفترة المحددة"
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"
    >
      {cards.map((c) => (
        <div
          key={c.label}
          className="rounded-2xl border px-3.5 py-3"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
        >
          <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
            {c.label}
          </div>
          <div className="tabular mt-1 text-base font-bold sm:text-lg" style={{ color: c.tone }}>
            <bdi dir={c.ltr ? 'ltr' : 'rtl'}>{c.value}</bdi>
          </div>
          <div className="tabular mt-0.5 truncate text-[11px]" style={{ color: 'var(--ink-soft)' }}>
            {c.sub}
          </div>
        </div>
      ))}
    </section>
  );
}
