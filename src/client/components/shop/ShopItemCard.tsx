'use client';

import { IconCheck, IconClock, IconEdit, IconLock, IconSparkles } from '@/client/components/icons';
import { formatNumber } from '@/domain/i18n/ar';
import type { ItemQuote } from '@/domain/shop/model';
import {
  CURRENCY_META,
  describeEffectAr,
  formatShortDueAt,
  translateShopReason,
} from './shop-labels';

interface Props {
  quote: ItemQuote;
  isEquippedAura: boolean;
  pendingDueAt: string | null;
  isOffline: boolean;
  onBuy: (quote: ItemQuote) => void;
  onEdit: (quote: ItemQuote) => void;
}

export function ShopItemCard({
  quote,
  isEquippedAura,
  pendingDueAt,
  isOffline,
  onBuy,
  onEdit,
}: Props) {
  const { version } = quote;
  const currency = CURRENCY_META[version.currency];
  const canBuyAnyMode = quote.eligible || quote.storeEligible;
  const storeOnly = !quote.eligible && quote.storeEligible;
  const primaryReason = !canBuyAnyMode && !quote.owned
    ? quote.storeEligibilityCodes.length > 0 && quote.storable
      ? translateShopReason(quote.storeEligibilityCodes[0]!)
      : quote.eligibilityCodes.length > 0
        ? translateShopReason(quote.eligibilityCodes[0]!)
        : 'غير متاح للشراء حالياً'
    : null;
  const canClickBuy = !isOffline && canBuyAnyMode;

  return (
    <article
      className="ct-card-hover flex min-w-0 flex-col justify-between rounded-2xl border p-4"
      style={{
        background: 'var(--surface-lift)',
        borderColor: isEquippedAura
          ? 'var(--jade-border)'
          : quote.owned
            ? 'var(--gold-border)'
            : 'var(--hairline)',
        opacity: version.enabled ? 1 : 0.72,
      }}
    >
      <div className="space-y-2.5">
        {/* Title + Edit + Currency */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="m-0 break-words text-base font-bold leading-snug" style={{ color: 'var(--ink)' }}>
              {version.title}
            </h3>
            {version.description ? (
              <p className="m-0 mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                {version.description}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onEdit(quote)}
            aria-label={`تعديل ${version.title}`}
            title="تعديل العنصر والتأثيرات"
            className="ct-surface-btn tap-target inline-flex shrink-0 items-center justify-center rounded-xl border px-2.5"
          >
            <IconEdit size={15} />
          </button>
        </div>

        {/* Status Pills */}
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          <span
            className="rounded-full px-2 py-0.5"
            style={{ background: currency.washVar, color: currency.colorVar }}
          >
            {currency.labelAr}
          </span>
          {!version.enabled ? (
            <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--surface)', color: 'var(--ink-muted)' }}>
              معطّل
            </span>
          ) : null}
          {isEquippedAura ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              <IconSparkles size={11} />
              مُجهّزة الآن
            </span>
          ) : quote.owned ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5"
              style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
            >
              <IconCheck size={11} />
              مُقتنى
            </span>
          ) : null}
          {quote.held > 0 ? (
            <span
              className="tabular rounded-full px-2 py-0.5"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              مُفعّل (<bdi dir="ltr">×{quote.held}</bdi>)
            </span>
          ) : null}
          {quote.inventoryCount > 0 ? (
            <span
              className="tabular rounded-full px-2 py-0.5"
              style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
            >
              في المخزن (<bdi dir="ltr">×{quote.inventoryCount}</bdi>)
            </span>
          ) : null}
          {pendingDueAt ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5"
              style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
              title={`تعديل معلق يُطبّق في ${formatShortDueAt(pendingDueAt)}`}
            >
              <IconClock size={11} />
              معلّق <span className="tabular">{formatShortDueAt(pendingDueAt)}</span>
            </span>
          ) : null}
          {version.min_contribution > 0 ? (
            <span
              className="tabular inline-flex items-center gap-1 rounded-full px-2 py-0.5"
              style={{ background: 'var(--surface)', color: 'var(--ink-soft)' }}
            >
              <IconLock size={10} />
              مساهمة <bdi dir="ltr">{formatNumber(version.min_contribution)}</bdi> فأكثر
            </span>
          ) : null}
        </div>

        {/* Mechanical Effects + Treat */}
        <ul className="m-0 list-none space-y-1 p-0 text-xs">
          {quote.resolved.map((eff, idx) => (
            <li
              key={`${eff.kind}-${idx}`}
              className="rounded-lg border px-2.5 py-1.5 leading-snug"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline)',
                color: 'var(--ink-soft)',
              }}
            >
              {describeEffectAr(eff, quote.amounts[idx])}
            </li>
          ))}
          {version.effect_spec.real_world_treat ? (
            <li
              className="rounded-lg border px-2.5 py-1.5 leading-snug"
              style={{
                background: 'var(--gold-wash)',
                borderColor: 'var(--gold-border)',
                color: 'var(--ink)',
              }}
            >
              مكافأة واقعية: {version.effect_spec.real_world_treat}
            </li>
          ) : null}
        </ul>

        {/* Limits Row */}
        {(version.daily_limit !== null ||
          version.weekly_limit !== null ||
          version.cooldown_minutes > 0) ? (
          <div className="tabular flex flex-wrap gap-x-3 gap-y-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            {version.daily_limit !== null ? (
              <span>
                اليوم: <bdi dir="ltr">{quote.purchasedToday}/{version.daily_limit}</bdi>
              </span>
            ) : null}
            {version.weekly_limit !== null ? (
              <span>
                الأسبوع: <bdi dir="ltr">{quote.purchasedWeek}/{version.weekly_limit}</bdi>
              </span>
            ) : null}
            {version.cooldown_minutes > 0 ? (
              <span>
                تهدئة: <bdi dir="ltr">{version.cooldown_minutes}</bdi>د
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Price + Buy Action + Clear Reason */}
      <div className="mt-4 space-y-2 border-t pt-3" style={{ borderColor: 'var(--hairline)' }}>
        <div className="flex items-center justify-between gap-2">
          <div className="tabular text-lg font-extrabold" style={{ color: currency.colorVar }}>
            <bdi dir="ltr">{formatNumber(quote.price)}</bdi>{' '}
            <span className="text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
              {currency.shortAr}
            </span>
          </div>

          <button
            type="button"
            disabled={!canClickBuy}
            onClick={() => onBuy(quote)}
            className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
            style={{
              background: canClickBuy ? 'var(--jade)' : 'var(--surface)',
              color: canClickBuy ? 'var(--jade-contrast)' : 'var(--ink-muted)',
              border: canClickBuy ? 'none' : '1px solid var(--hairline-strong)',
            }}
          >
            {quote.owned ? 'مُقتنى' : isOffline ? 'غير متصل' : storeOnly ? 'شراء للمخزن' : 'شراء'}
          </button>
        </div>

        {primaryReason ? (
          <p className="m-0 text-[11px] leading-snug" style={{ color: 'var(--crimson-text)' }}>
            {primaryReason}
            {quote.nextAt ? (
              <>
                {' '}· متاح في <bdi dir="ltr">{formatShortDueAt(quote.nextAt)}</bdi>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}
