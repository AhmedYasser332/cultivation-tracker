'use client';

import { IconAlert } from '@/client/components/icons';
import type { DebtGateStatus } from '@/domain/i18n/ar';
import { formatNumber } from '@/domain/i18n/ar';

interface Props {
  stoneBalance: number;
  availableContribution: number;
  lifetimeContribution: number;
  worldEssence: number;
  creditBalance: number;
  nextLockedChapter: number;
  debtStatus?: DebtGateStatus;
}

export function ShopBalancesHeader({
  stoneBalance,
  availableContribution,
  lifetimeContribution,
  worldEssence,
  creditBalance,
  nextLockedChapter,
  debtStatus,
}: Props) {
  const inDebt = stoneBalance < 0;
  const remainingTotalHeadroom = debtStatus
    ? Math.max(0, debtStatus.debtMaxTotal - Math.max(0, -stoneBalance))
    : 0;

  return (
    <section aria-label="أرصدة المتجر" className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {/* 1. Spirit Stones (S) */}
        <div
          className="min-w-0 rounded-2xl border p-2.5 lg:px-4 lg:py-2"
          style={{
            background: inDebt ? 'var(--crimson-wash)' : 'var(--surface-lift)',
            borderColor: inDebt ? 'var(--crimson-border)' : 'var(--gold-border)',
          }}
        >
          <div className="flex items-center justify-between gap-1 text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
            <span className="truncate">الأحجار الروحية</span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}>
              <bdi dir="ltr">S</bdi>
            </span>
          </div>
          <div
            className="tabular mt-0.5 break-words text-xl font-bold leading-tight lg:text-lg"
            style={{ color: inDebt ? 'var(--crimson-text)' : 'var(--gold)' }}
            title={`${stoneBalance} حجر روحي`}
          >
            <bdi dir="ltr">{formatNumber(stoneBalance)}</bdi>
          </div>
          <div className="mt-1 text-[11px]" style={{ color: inDebt ? 'var(--crimson-text)' : 'var(--ink-muted)' }}>
            {inDebt && debtStatus?.debtEnabled ? (
              <>
                متبقٍ من السقف <bdi dir="ltr">{formatNumber(remainingTotalHeadroom)}</bdi> حجر
              </>
            ) : inDebt ? (
              'رصيد سالب — سدد الدين لاستعادة الشراء'
            ) : (
              'للباقات، الحبوب، وحماية القلب'
            )}
          </div>
        </div>

        {/* 2. Sect Contribution (C — available + lifetime) */}
        <div
          className="min-w-0 rounded-2xl border p-2.5 lg:px-4 lg:py-2"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--jade-border)' }}
        >
          <div className="flex items-center justify-between gap-1 text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
            <span className="truncate">مساهمة الطائفة</span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}>
              <bdi dir="ltr">C</bdi>
            </span>
          </div>
          <div
            className="tabular mt-0.5 break-words text-xl font-bold leading-tight lg:text-lg"
            style={{ color: 'var(--jade)' }}
            title={`المتاح: ${availableContribution} • التراكمي: ${lifetimeContribution}`}
          >
            <bdi dir="ltr">{formatNumber(availableContribution)}</bdi>
          </div>
          <div className="tabular mt-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            متاح للصرف · التراكمي <bdi dir="ltr" className="font-semibold">{formatNumber(lifetimeContribution)}</bdi>
          </div>
        </div>

        {/* 3. World Essence (E) */}
        <div
          className="min-w-0 rounded-2xl border p-2.5 lg:px-4 lg:py-2"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline-strong)' }}
        >
          <div className="flex items-center justify-between gap-1 text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
            <span className="truncate">جوهر العالم</span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
              <bdi dir="ltr">E</bdi>
            </span>
          </div>
          <div
            className="tabular mt-0.5 break-words text-xl font-bold leading-tight lg:text-lg"
            style={{ color: 'var(--ink)' }}
            title={`${worldEssence} جوهر عالم`}
          >
            <bdi dir="ltr">{formatNumber(worldEssence)}</bdi>
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            آثار العالم، الكثافة، والهالات
          </div>
        </div>

        {/* 4. Chapter Credits */}
        <div
          className="min-w-0 rounded-2xl border p-2.5 lg:px-4 lg:py-2"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline-strong)' }}
        >
          <div className="flex items-center justify-between gap-1 text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
            <span className="truncate">رصيد الفصول</span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}>
              فصل
            </span>
          </div>
          <div
            className="tabular mt-0.5 break-words text-xl font-bold leading-tight lg:text-lg"
            style={{ color: 'var(--jade)' }}
            title={`${creditBalance} رصيد فصل`}
          >
            <bdi dir="ltr">{formatNumber(creditBalance)}</bdi>
          </div>
          <div className="tabular mt-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            الفصل المغلق التالي <bdi dir="ltr" className="font-semibold">#{nextLockedChapter}</bdi>
          </div>
        </div>
      </div>

      {inDebt ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--ink)',
          }}
        >
          <IconAlert size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
          <div>
            <strong className="font-bold">
              مشتريات الأحجار الروحية (S) موقوفة مؤقتاً أثناء الدين (
              <bdi dir="ltr">{formatNumber(stoneBalance)}</bdi> حجر).
            </strong>{' '}
            تظل عناصر <strong>مساهمة الطائفة (C)</strong> و<strong>جوهر العالم (E)</strong> وأرصدة الفصول الحالية
            متاحة دون توقف
            {debtStatus?.debtEnabled
              ? `، كما يتاح فتح فصل واحد بالاستدانة (+${debtStatus.debtSurchargePct}%) أو بتذكرة الإحماء اليومية.`
              : '.'}
          </div>
        </div>
      ) : null}
    </section>
  );
}
