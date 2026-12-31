'use client';

import type { LedgerBreakthroughBanner } from '@/client/types/bootstrap';
import { describeBreakthroughImpact } from '@/domain/ledger-breakdown';
import { formatNumber } from '@/domain/i18n/ar';

export function LedgerBreakthroughCard({ bt }: { bt: LedgerBreakthroughBanner }) {
  const timeStr = new Date(bt.reached_at).toLocaleTimeString('ar-EG-u-nu-latn', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="rounded-xl border px-3.5 py-3"
      style={{
        background: 'var(--gold-wash)',
        borderColor: 'var(--gold-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-bold"
            style={{ background: 'var(--surface-lift)', color: 'var(--gold)' }}
          >
            ⚡ اختراق رتبة
          </span>
          <strong className="text-sm" style={{ color: 'var(--ink)' }}>
            المرتبة <bdi dir="ltr">#{bt.from_rank}</bdi> ← <bdi dir="ltr">#{bt.to_rank}</bdi>{' '}
            ({bt.realm_name_ar})
          </strong>
        </div>
        <div className="tabular flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: 'var(--gold)' }}>
          {bt.gap_change_pct > 0 && (
            <span>
              فجوة المرتبة <bdi dir="ltr">+{bt.gap_change_pct}%</bdi>
            </span>
          )}
          <span style={{ color: 'var(--ink-muted)' }}>{timeStr}</span>
        </div>
      </div>

      <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
        {describeBreakthroughImpact(bt)}
      </p>

      <div className="tabular mt-1.5 flex flex-wrap gap-3 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
        <span>
          التشي التراكمي لحظة الاختراق: <bdi dir="ltr">{formatNumber(bt.cumulative_qi_at)} Qi</bdi>
        </span>
        <span>
          الفجوة الجديدة: <bdi dir="ltr">{formatNumber(bt.to_gap)} Qi</bdi>
        </span>
      </div>
    </div>
  );
}
