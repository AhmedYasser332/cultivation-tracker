import type { VaultHistoryResult, VaultBreakthrough } from '@/domain/vault/contracts';
import { formatNumber } from '@/domain/i18n/ar';

type BucketRow = VaultHistoryResult['buckets'][number];

export function settlementLabel(bucket: Pick<BucketRow, 'settled' | 'voidedAt' | 'claimedAt'>) {
  if (bucket.settled?.reversedByEventId) return 'مستلم ثم معكوس';
  if (bucket.voidedAt) return 'ملغى';
  return bucket.claimedAt ? 'مستلم' : 'بانتظار الاستلام';
}

export function GapChange({ event }: { event: VaultBreakthrough }) {
  const { fromGap, toGap, toRank } = event;
  if (fromGap === null || toGap === null) return null;
  if (fromGap === toGap) return (
    <div>{toRank === 39 ? 'عند القمة تُستخدم فجوة آخر مرتبتين.' : 'لم تتغيّر فجوة المرتبة.'} <bdi dir="ltr">{formatNumber(toGap)} Qi</bdi></div>
  );
  return <div>تغيّرت فجوة المرتبة من <bdi dir="ltr">{formatNumber(fromGap)}</bdi> إلى <bdi dir="ltr">{formatNumber(toGap)} Qi</bdi>.</div>;
}

export function PricingFormula({ pricing, prevRank }: { pricing: BucketRow['pricing']; prevRank?: number | null }) {
  if (!pricing) return null;
  const rank = typeof pricing.rank === 'number' ? pricing.rank : null;
  const gap = typeof pricing.realmGap === 'number' ? pricing.realmGap : null;
  const qiRaw = typeof pricing.qiRaw === 'number' ? pricing.qiRaw : null;
  const mult = typeof pricing.mult === 'number' ? pricing.mult : null;
  const iw = typeof pricing.iwLevels === 'number' ? pricing.iwLevels : null;
  const essBase = typeof pricing.essenceBase === 'number' ? pricing.essenceBase : null;
  const jumped = rank !== null && prevRank !== null && prevRank !== undefined && rank > prevRank;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs opacity-85">
      {rank !== null && (
        <span className="rounded border px-1.5 py-0.5">
          المرتبة <bdi dir="ltr">#{rank}</bdi>
          {rank === 39 && ' · تُحسب الفجوة بين المرتبتين 38 و39'}
          {pricing.realmNameAr ? ` (${pricing.realmNameAr})` : ''}
        </span>
      )}
      {gap !== null && pricing.qiUnit === 'bp' && qiRaw !== null && (
        <span className="rounded border px-1.5 py-0.5">
          <bdi dir="ltr">
            {(qiRaw / 100).toFixed(2)}% × {formatNumber(gap)}
            {mult && mult !== 1 ? ` × ${mult.toFixed(2)}` : ''}
          </bdi>
        </span>
      )}
      {pricing.essenceScaled && essBase !== null && essBase > 0 && iw !== null && (
        <span className="rounded border px-1.5 py-0.5">
          جوهر: <bdi dir="ltr">{essBase} × {((30 + iw) / 30).toFixed(2)}</bdi>
        </span>
      )}
      {jumped && (
        <span
          className="rounded border px-1.5 py-0.5 font-semibold"
          style={{ borderColor: 'var(--gold-border)', background: 'var(--gold-wash)', color: 'var(--gold)' }}
        >
          انتقال إلى المرتبة <bdi dir="ltr">#{rank}</bdi>
        </span>
      )}
    </div>
  );
}
