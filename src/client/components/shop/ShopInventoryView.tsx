'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconCheck, IconClock, IconSparkles } from '@/client/components/icons';
import { formatNumber } from '@/domain/i18n/ar';
import { groupInventoryStacks, TOGGL_HUD_EFFECT_KINDS } from '@/domain/shop/inventory';
import type { ActiveShopEffect, InventoryItem, UseReceipt } from '@/domain/shop/model';
import {
  CURRENCY_META,
  describeActiveShopEffectAr,
  describeEffectAr,
  formatRemainingCountdownAr,
  formatShortDueAt,
  translateShopReason,
} from './shop-labels';

interface Props {
  inventory: readonly InventoryItem[];
  activeEffects: readonly ActiveShopEffect[];
  isOffline: boolean;
  onUseSuccess: (receipt: UseReceipt, item: InventoryItem) => Promise<void>;
  onStaleRefresh: () => Promise<void>;
  onGoToCatalog: () => void;
  onError: (msg: string) => void;
}

export function ShopInventoryView({
  inventory,
  activeEffects,
  isOffline,
  onUseSuccess,
  onStaleRefresh,
  onGoToCatalog,
  onError,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (activeEffects.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [activeEffects.length]);

  const stacks = useMemo(() => groupInventoryStacks(inventory), [inventory]);

  async function handleUse(item: InventoryItem) {
    if (busyId || isOffline || !item.useEligible) return;
    setBusyId(item.id);
    try {
      const receipt = await apiFetchJson<UseReceipt>('/api/shop/use', {
        method: 'POST',
        body: { inventoryId: item.id },
        idempotencyIntent: `shop_use:${item.id}`,
      });
      await onUseSuccess(receipt, item);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        onError(translateShopReason(err.payload.error ?? err.message));
        if (err.status === 409) {
          await onStaleRefresh();
        }
      } else {
        onError(err instanceof Error ? err.message : 'تعذر تفعيل العنصر من المخزن');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Section A: Active / Armed Buffs */}
      <section
        aria-label="التأثيرات المفعّلة حالياً"
        className="space-y-3 rounded-2xl border p-4 sm:p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconSparkles size={18} style={{ color: 'var(--jade)' }} />
            <h2 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
              التأثيرات المفعّلة حالياً
            </h2>
            <span
              className="tabular rounded-full px-2 py-0.5 text-xs font-bold"
              style={{
                background: activeEffects.length > 0 ? 'var(--jade-wash)' : 'var(--surface)',
                color: activeEffects.length > 0 ? 'var(--jade)' : 'var(--ink-muted)',
              }}
            >
              <bdi dir="ltr">{activeEffects.length}</bdi>
            </span>
          </div>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            مضاعفات الخلوة والتركيز تظهر تلقائياً في إضافة Toggl
          </span>
        </div>

        {activeEffects.length === 0 ? (
          <p className="m-0 rounded-xl border border-dashed px-4 py-3 text-xs" style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-muted)' }}>
            لا توجد تأثيرات أو إكسيرات مفعّلة في هذه اللحظة — فعّل ما تشاء من المخزن أدناه قبل بدء جلستك.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {activeEffects.map((eff) => {
              const isToggl = TOGGL_HUD_EFFECT_KINDS.has(eff.kind);
              const isTimedExhausted = eff.kind === 'arm_timed_qi_boost' && (eff.remainingQi ?? 0) <= 0;
              const startMs = Date.parse(eff.startsAt);
              const endMs = eff.endsAt ? Date.parse(eff.endsAt) : Number.NaN;
              const isExpired = Number.isFinite(endMs) && endMs <= nowMs;
              const isScheduled = !isExpired && Number.isFinite(startMs) && startMs > nowMs;
              const countdown = isExpired ? null : formatRemainingCountdownAr(eff.endsAt, nowMs);
              return (
                <article
                  key={eff.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border p-3.5"
                  style={{
                    background: isExpired || isTimedExhausted ? 'var(--surface)' : 'var(--jade-wash)',
                    borderColor: isExpired || isTimedExhausted ? 'var(--hairline)' : 'var(--jade-border)',
                  }}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                        {eff.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1">
                        {isToggl && !isExpired ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: 'var(--surface-lift)', color: 'var(--jade)' }}
                          >
                            يظهر في Toggl
                          </span>
                        ) : null}
                        {isExpired ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: 'var(--surface-lift)', color: 'var(--ink-muted)' }}
                          >
                            انتهى
                          </span>
                        ) : isScheduled ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                          >
                            مجدول ({formatShortDueAt(eff.startsAt)})
                          </span>
                        ) : isTimedExhausted ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                          >
                            اكتمل السقف
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                          >
                            <IconCheck size={10} />
                            مفعّل
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                      {describeActiveShopEffectAr(eff)}
                    </p>
                  </div>

                  <div className="tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {eff.remaining !== null && eff.originalCharges !== null ? (
                      <span>
                        الشحنات المتبقية:{' '}
                        <strong style={{ color: 'var(--ink)' }}>
                          <bdi dir="ltr">{eff.remaining}/{eff.originalCharges}</bdi>
                        </strong>
                      </span>
                    ) : null}
                    {isExpired ? (
                      <span className="inline-flex items-center gap-1">
                        <IconClock size={11} />
                        <span>انتهت الصلاحية</span>
                      </span>
                    ) : countdown ? (
                      <span className="inline-flex items-center gap-1">
                        <IconClock size={11} />
                        <span>{isTimedExhausted ? 'ينتهي خلال' : 'متبقٍ'} {countdown}</span>
                      </span>
                    ) : (
                      <span>يبقى مفعّلاً حتى استهلاكه</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section B: Stored Inventory Items (purely from `inv`, independent of archived catalog items) */}
      <section aria-label="مقتنيات المخزن" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            مقتنيات المخزن (<bdi dir="ltr" className="tabular">{inventory.length}</bdi>)
          </h2>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            التفعيل يستهلك نسخة واحدة من المخزن فوراً
          </span>
        </div>

        {stacks.length === 0 ? (
          <div
            className="space-y-3 rounded-2xl border p-8 text-center"
            style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
          >
            <p className="m-0 text-sm" style={{ color: 'var(--ink-muted)' }}>
              المخزن فارغ حالياً — اشترِ الحبوب والإكسيرات من المتجر وخزّنها هنا لاستخدامها وقتما تشاء.
            </p>
            <button
              type="button"
              onClick={onGoToCatalog}
              className="tap-target rounded-xl px-4 py-2 text-xs font-bold"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              تصفّح كتالوج المتجر
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stacks.map((stack) => {
              const item = stack.nextItem;
              const currency = CURRENCY_META[item.currency];
              const isPureTreat = item.effectSpec.effects.length === 0 && Boolean(item.effectSpec.real_world_treat);
              const primaryBlocker = !item.useEligible && item.useEligibilityCodes.length > 0
                ? translateShopReason(item.useEligibilityCodes[0]!)
                : null;
              const canActivate = !isOffline && item.useEligible && busyId === null;
              const isBusy = busyId === item.id;

              return (
                <article
                  key={stack.key}
                  className="ct-card-hover flex min-w-0 flex-col justify-between rounded-2xl border p-4"
                  style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="m-0 break-words text-base font-bold leading-snug" style={{ color: 'var(--ink)' }}>
                          {item.title}
                        </h3>
                        {item.description ? (
                          <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                            {item.description}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className="tabular shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold"
                        style={{ background: 'var(--gold-wash)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
                      >
                        <bdi dir="ltr">×{stack.count}</bdi>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span
                        className="rounded-full px-2 py-0.5"
                        style={{ background: currency.washVar, color: currency.colorVar }}
                      >
                        {currency.labelAr}
                      </span>
                      <span
                        className="tabular rounded-full px-2 py-0.5"
                        style={{ background: 'var(--surface)', color: 'var(--ink-muted)' }}
                      >
                        اقتناء: {formatShortDueAt(stack.acquiredAtFirst)}
                      </span>
                    </div>

                    <ul className="m-0 list-none space-y-1 p-0 text-xs">
                      {item.effectSpec.effects.map((eff, idx) => (
                        <li
                          key={`${eff.kind}-${idx}`}
                          className="rounded-lg border px-2.5 py-1.5 leading-snug"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--hairline)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          {describeEffectAr(eff, item.amounts[idx])}
                        </li>
                      ))}
                      {item.effectSpec.real_world_treat ? (
                        <li
                          className="rounded-lg border px-2.5 py-1.5 leading-snug"
                          style={{
                            background: 'var(--gold-wash)',
                            borderColor: 'var(--gold-border)',
                            color: 'var(--ink)',
                          }}
                        >
                          مكافأة واقعية: {item.effectSpec.real_world_treat}
                        </li>
                      ) : null}
                    </ul>

                    {(item.delta.qi > 0 || item.delta.essence > 0 || item.delta.contribution > 0) ? (
                      <div className="tabular flex flex-wrap gap-2 text-[11px] font-semibold" style={{ color: 'var(--jade)' }}>
                        {item.delta.qi > 0 ? <span><bdi dir="ltr">+{formatNumber(item.delta.qi)} Qi</bdi> عند التفعيل</span> : null}
                        {item.delta.essence > 0 ? <span><bdi dir="ltr">+{formatNumber(item.delta.essence)}</bdi> جوهر</span> : null}
                        {item.delta.contribution > 0 ? <span><bdi dir="ltr">+{formatNumber(item.delta.contribution)}</bdi> مساهمة</span> : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 space-y-2 border-t pt-3" style={{ borderColor: 'var(--hairline)' }}>
                    <button
                      type="button"
                      disabled={!canActivate}
                      onClick={() => void handleUse(item)}
                      className="tap-target w-full rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-45"
                      style={{
                        background: canActivate ? 'var(--jade)' : 'var(--surface)',
                        color: canActivate ? 'var(--jade-contrast)' : 'var(--ink-muted)',
                        border: canActivate ? 'none' : '1px solid var(--hairline-strong)',
                      }}
                    >
                      {isBusy
                        ? 'جارٍ التفعيل...'
                        : isOffline
                          ? 'غير متصل'
                          : isPureTreat
                            ? 'صرف المكافأة الآن'
                            : 'تفعيل الآن'}
                    </button>

                    {primaryBlocker ? (
                      <p className="m-0 text-[11px] leading-snug" style={{ color: 'var(--crimson-text)' }}>
                        {primaryBlocker}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
