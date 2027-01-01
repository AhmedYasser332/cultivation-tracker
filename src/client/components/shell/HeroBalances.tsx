import type { AccountStateRow } from '@/domain/types';
import { formatNumber } from '@/domain/i18n/ar';

export function HeroBalances({ account, compact = false }: { account: AccountStateRow; compact?: boolean }) {
  const values = [
    ['التشي', account.cumulative_qi],
    ['الأحجار', account.stone_balance],
    ['الجوهر', account.world_essence],
    ['المساهمة', account.sect_contribution],
  ] as const;
  return (
    <dl className={`m-0 grid min-w-0 rounded-2xl border border-(--sky-border) bg-(--sky-surface) text-center tabular-nums
      ${compact ? 'grid-cols-4 min-w-[260px] max-w-[340px] px-1 py-1 text-[11px]' : 'w-full grid-cols-2 py-2 text-xs sm:grid-cols-4'}`}>
      {values.map(([label, amount], index) => (
        <div
          key={label}
          className={`min-w-0 px-1.5 ${
            compact
              ? 'border-s border-(--sky-border) first:border-s-0'
              : `${index % 2 === 1 ? 'border-s border-(--sky-border)' : ''} ${index >= 2 ? 'border-t border-(--sky-border) pt-1.5 sm:border-t-0 sm:border-s sm:pt-0' : ''}`
          }`}
        >
          <dt className="truncate text-(--sky-muted)">{label}</dt>
          <dd className={`m-0 whitespace-nowrap font-bold ${compact ? '' : 'text-base sm:text-xl'}`}
            style={{ color: amount < 0 ? 'var(--sky-ink)' : index % 2 ? 'var(--sky-gold)' : 'var(--sky-accent)' }}>
            <bdi dir="ltr">{formatNumber(amount)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
