'use client';

import type { LedgerFeedItem } from '@/client/types/bootstrap';
import { formatNumber, formatSignedDelta } from '@/domain/i18n/ar';

export function BalanceDeltaRow({ item }: { item: LedgerFeedItem }) {
  const qi = item.qi_delta ?? 0;
  const stones = item.stone_delta ?? 0;
  const credits = item.credit_delta ?? 0;
  const essence = item.essence_delta ?? 0;
  const contribution = item.contribution_delta ?? 0;
  const committed = item.committed_delta ?? 0;

  return (
    <div className="tabular flex flex-wrap items-center gap-2 text-xs font-bold">
      {qi !== 0 ? (
        <span style={{ color: qi > 0 ? 'var(--jade)' : 'var(--crimson-text)' }}>
          <bdi dir="ltr">{formatSignedDelta(qi, 'Qi')}</bdi>
        </span>
      ) : null}
      {stones !== 0 ? (
        <span style={{ color: stones > 0 ? 'var(--gold)' : 'var(--crimson-text)' }}>
          <bdi dir="ltr">{stones > 0 ? `+${formatNumber(stones)}` : formatNumber(stones)}</bdi> حجر
        </span>
      ) : null}
      {credits !== 0 ? (
        <span style={{ color: credits > 0 ? 'var(--jade)' : 'var(--crimson-text)' }}>
          <bdi dir="ltr">{credits > 0 ? `+${formatNumber(credits)}` : formatNumber(credits)}</bdi> رصيد
        </span>
      ) : null}
      {essence !== 0 ? (
        <span style={{ color: essence > 0 ? 'var(--jade)' : 'var(--crimson-text)' }}>
          <bdi dir="ltr">{essence > 0 ? `+${formatNumber(essence)}` : formatNumber(essence)}</bdi> جوهر
        </span>
      ) : null}
      {contribution !== 0 ? (
        <span style={{ color: 'var(--gold)' }}>
          <bdi dir="ltr">+{formatNumber(contribution)}</bdi> مساهمة
        </span>
      ) : null}
      {committed !== 0 ? (
        <span style={{ color: 'var(--crimson-text)' }}>
          <bdi dir="ltr">-{formatNumber(committed)}</bdi> مساهمة
        </span>
      ) : null}
    </div>
  );
}
