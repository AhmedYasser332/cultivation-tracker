'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconSparkles } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { formatNumber } from '@/domain/i18n/ar';
import type { DeliveryMode, ItemQuote, Receipt } from '@/domain/shop/model';
import { CURRENCY_META, describeEffectAr, formatPct, translateShopReason } from './shop-labels';

interface Props {
  quote: ItemQuote | null;
  currentBalances: {
    stones: number;
    availableContribution: number;
    worldEssence: number;
  };
  isOffline: boolean;
  onClose: () => void;
  onSuccess: (receipt: Receipt, quote: ItemQuote) => Promise<void>;
  onAmbiguous: () => Promise<void>;
  onStaleRefresh: (itemId: string) => Promise<void>;
}

export function PurchaseSheet(props: Props) {
  if (!props.quote) return null;
  return <PurchaseSheetBody key={props.quote.itemId} {...props} quote={props.quote} />;
}

function PurchaseSheetBody({
  quote,
  currentBalances,
  isOffline,
  onClose,
  onSuccess,
  onAmbiguous,
  onStaleRefresh,
}: Omit<Props, 'quote'> & { quote: ItemQuote }) {
  const [mode, setMode] = useState<DeliveryMode>(() =>
    quote.storable && (quote.storeEligible || !quote.eligible) ? 'store' : 'use'
  );
  const [submitting, setSubmitting] = useState(false);
  const [staleNotice, setStaleNotice] = useState<{ price: number; currency: string; balance: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveMode: DeliveryMode = quote.storable ? mode : 'use';
  const modeEligible = effectiveMode === 'store' ? quote.storeEligible : quote.eligible;
  const modeReasons = effectiveMode === 'store' ? quote.storeEligibilityCodes : quote.eligibilityCodes;

  const currency = CURRENCY_META[quote.version.currency];
  const beforeBalance =
    quote.version.currency === 'stones'
      ? currentBalances.stones
      : quote.version.currency === 'sect_contribution'
        ? currentBalances.availableContribution
        : currentBalances.worldEssence;
  const afterBalance = beforeBalance - quote.price;

  async function handleConfirm() {
    if (!quote || submitting || isOffline || !modeEligible) return;
    setSubmitting(true);
    setErrorMsg(null);
    setStaleNotice(null);
    try {
      const receipt = await apiFetchJson<Receipt>('/api/shop/buy', {
        method: 'POST',
        body: {
          itemId: quote.itemId,
          expectedRev: quote.rev,
          quote: quote.fingerprint,
          mode: effectiveMode,
        },
        idempotencyIntent: `shop_buy:${quote.itemId}:${quote.rev}:${effectiveMode}:${quote.fingerprint}`,
      });
      await onSuccess(receipt, quote);
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.ambiguous) {
          // Keep this exact fingerprint and intent available for a safe replay.
          setErrorMsg(err.message);
          await onAmbiguous();
        } else if (err.status === 409) {
          setStaleNotice({ price: quote.price, currency: currency.shortAr, balance: beforeBalance });
          await onStaleRefresh(quote.itemId);
        } else {
          setErrorMsg(translateShopReason(err.payload.error ?? err.message));
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام الشراء');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog
      open={Boolean(quote)}
      onClose={() => {
        if (!submitting) {
          setStaleNotice(null);
          setErrorMsg(null);
          onClose();
        }
      }}
      title={`تأكيد الشراء — ${quote.version.title}`}
    >
      <div className="space-y-4 text-sm">
        {staleNotice ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border p-3 text-xs"
            style={{
              background: 'var(--gold-wash)',
              borderColor: 'var(--gold-border)',
              color: 'var(--ink)',
            }}
          >
            <IconAlert size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--gold)' }} />
            <div role="alert">
              تغيّر العرض أو حالة الحساب. راجع القيم قبل التأكيد مجدداً.
              <div>السعر <bdi dir="ltr">{staleNotice.price}</bdi> {staleNotice.currency} ← <bdi dir="ltr">{quote.price}</bdi> {currency.shortAr}</div>
              <div>الرصيد <bdi dir="ltr">{staleNotice.balance}</bdi> {staleNotice.currency} ← <bdi dir="ltr">{beforeBalance}</bdi> {currency.shortAr}</div>
            </div>
          </div>
        ) : null}

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-xl border p-3 text-xs"
            style={{
              background: 'var(--crimson-wash)',
              borderColor: 'var(--crimson-border)',
              color: 'var(--crimson-text)',
            }}
          >
            {errorMsg}
          </div>
        ) : null}

        {quote.version.description ? (
          <p
            className="m-0 rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline)',
              color: 'var(--ink-soft)',
            }}
          >
            {quote.version.description}
          </p>
        ) : null}

        {/* Delivery Mode Selector for storable items */}
        {quote.storable ? (
          <div className="space-y-1.5">
            <div className="text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
              طريقة الاستلام
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="طريقة استلام العنصر">
              <button
                type="button"
                role="radio"
                aria-checked={effectiveMode === 'store'}
                onClick={() => setMode('store')}
                className="tap-target rounded-xl border p-3 text-start text-xs transition-colors"
                style={{
                  background: effectiveMode === 'store' ? 'var(--jade-wash)' : 'var(--surface)',
                  borderColor: effectiveMode === 'store' ? 'var(--jade-border)' : 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              >
                <div className="font-bold" style={{ color: effectiveMode === 'store' ? 'var(--jade)' : 'var(--ink)' }}>
                  تخزين في المخزن (موصى به)
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  يُحفظ في مخزنك وتفعّله وقتما تشاء
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={effectiveMode === 'use'}
                onClick={() => setMode('use')}
                className="tap-target rounded-xl border p-3 text-start text-xs transition-colors"
                style={{
                  background: effectiveMode === 'use' ? 'var(--gold-wash)' : 'var(--surface)',
                  borderColor: effectiveMode === 'use' ? 'var(--gold-border)' : 'var(--hairline-strong)',
                  color: 'var(--ink)',
                  opacity: quote.eligible ? 1 : 0.7,
                }}
              >
                <div className="font-bold" style={{ color: effectiveMode === 'use' ? 'var(--gold)' : 'var(--ink)' }}>
                  شراء وتفعيل فوري الآن
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  {quote.eligible
                    ? 'يُطبّق الأثر مباشرة فور الشراء'
                    : translateShopReason(quote.eligibilityCodes[0] ?? 'غير متاح فورياً')}
                </div>
              </button>
            </div>
          </div>
        ) : null}

        {/* Balance Before -> After */}
        <div
          className="grid grid-cols-3 gap-2 rounded-2xl border p-3 text-center text-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <div>
            <div style={{ color: 'var(--ink-muted)' }}>الرصيد الحالي</div>
            <div className="tabular mt-1 text-base font-bold" style={{ color: 'var(--ink)' }}>
              <bdi dir="ltr">{formatNumber(beforeBalance)}</bdi>
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--ink-muted)' }}>التكلفة ({currency.shortAr})</div>
            <div className="tabular mt-1 text-base font-bold" style={{ color: currency.colorVar }}>
              <bdi dir="ltr">-{formatNumber(quote.price)}</bdi>
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--ink-muted)' }}>بعد الشراء</div>
            <div
              className="tabular mt-1 text-base font-bold"
              style={{ color: afterBalance < 0 ? 'var(--crimson-text)' : 'var(--jade)' }}
            >
              <bdi dir="ltr">{formatNumber(afterBalance)}</bdi>
            </div>
          </div>
        </div>

        {/* Resolved Effects */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
            {effectiveMode === 'store' ? 'التأثيرات عند تفعيل العنصر من المخزن' : 'التأثيرات التي ستُطبّق فعلياً الآن'}
          </div>
          <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
            {quote.resolved.map((eff, idx) => (
              <li
                key={`${eff.kind}-${idx}`}
                className="flex items-center gap-2 rounded-xl border px-3 py-2"
                style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink)' }}
              >
                <IconSparkles size={14} className="shrink-0" style={{ color: 'var(--jade)' }} />
                <span>{describeEffectAr(eff, quote.amounts[idx])}</span>
              </li>
            ))}
            {quote.version.effect_spec.real_world_treat ? (
              <li
                className="rounded-xl border px-3 py-2 font-semibold"
                style={{
                  background: 'var(--gold-wash)',
                  borderColor: 'var(--gold-border)',
                  color: 'var(--ink)',
                }}
              >
                مكافأة واقعية: {quote.version.effect_spec.real_world_treat}
              </li>
            ) : null}
          </ul>
        </div>

        {/* Weekly Qi Reservation Notice */}
        {(quote.reservedBp ?? 0) > 0 || (quote.reservedQi ?? 0) > 0 ? (
          <div
            className="rounded-xl border px-3 py-2 text-xs"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink-soft)' }}
          >
            يحجز من السقف الأسبوعي لتشي المتجر:{' '}
            <bdi dir="ltr" className="tabular font-bold">
              {formatPct(quote.reservedBp ?? 0)}
            </bdi>{' '}
            (<bdi dir="ltr" className="tabular font-bold">{formatNumber(quote.reservedQi ?? 0)} Qi</bdi>).
            {quote.soleDose ? (
              <span className="mt-1 block font-semibold" style={{ color: 'var(--gold)' }}>
                استثناء الجرعة الوحيدة مفعّل (25% من الفجوة كجرعة أسبوعية منفردة).
              </span>
            ) : null}
          </div>
        ) : null}

        {!modeEligible && modeReasons.length > 0 ? (
          <div
            className="rounded-xl border px-3 py-2 text-xs font-semibold"
            style={{
              background: 'var(--crimson-wash)',
              borderColor: 'var(--crimson-border)',
              color: 'var(--crimson-text)',
            }}
          >
            {translateShopReason(modeReasons[0]!)}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-semibold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={submitting || isOffline || !modeEligible}
            onClick={() => void handleConfirm()}
            className="tap-target rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-45"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {submitting
              ? 'جارٍ التنفيذ...'
              : effectiveMode === 'store'
                ? 'شراء وتخزين في المخزن'
                : 'تأكيد الشراء والتفعيل الآن'}
          </button>
        </div>
      </div>
    </AppDialog>
  );
}
