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
    <dl className={`m-0 grid min-w-0 grid-cols-4 rounded-2xl border border-(--sky-border) bg-(--sky-surface) text-center
      ${compact ? 'w-[290px] text-[11px]' : 'w-full py-2 text-xs'}`}>
      {values.map(([label, amount], index) => (
        <div key={label} className="min-w-0 border-s border-(--sky-border) px-0.5 first:border-s-0">
          <dt className="text-(--sky-muted)">{label}</dt>
          <dd className={`m-0 font-bold ${compact ? '' : 'text-base sm:text-xl'}`}
            style={{ color: amount < 0 ? 'var(--sky-ink)' : index % 2 ? 'var(--sky-gold)' : 'var(--sky-accent)' }}>
            <bdi dir="ltr">{formatNumber(amount)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
