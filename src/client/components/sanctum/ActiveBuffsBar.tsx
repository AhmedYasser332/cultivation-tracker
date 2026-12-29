'use client';

import { useEffect, useState } from 'react';
import { IconClock, IconSparkles } from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import { TOGGL_HUD_EFFECT_KINDS } from '@/domain/shop/inventory';
import { describeActiveShopEffectAr, formatRemainingCountdownAr } from '@/client/components/shop/shop-labels';

export function ActiveBuffsBar() {
  const { data, openShopInventory } = useCultivation();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const rawEffects = data?.activeShopEffects ?? [];
  const effects = rawEffects.filter((eff) => {
    if (!eff.endsAt) return true;
    const endMs = Date.parse(eff.endsAt);
    return !Number.isFinite(endMs) || endMs > nowMs;
  });
  const inventoryCount = data?.inventoryCount ?? 0;

  useEffect(() => {
    if (rawEffects.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [rawEffects.length]);

  if (effects.length === 0 && inventoryCount === 0) return null;

  return (
    <section
      aria-label="التأثيرات المفعّلة والمخزن"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs"
      style={{
        background: effects.length > 0 ? 'var(--jade-wash)' : 'var(--surface-lift)',
        borderColor: effects.length > 0 ? 'var(--jade-border)' : 'var(--hairline)',
      }}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 font-bold" style={{ color: 'var(--ink)' }}>
          <IconSparkles size={14} style={{ color: 'var(--jade)' }} />
          <span>{effects.length > 0 ? 'مفعّل الآن:' : 'المخزن جاهز:'}</span>
        </span>
        {effects.length === 0 ? (
          <span style={{ color: 'var(--ink-muted)' }}>
            لديك <strong className="tabular"><bdi dir="ltr">{inventoryCount}</bdi></strong> عناصر محفوظة بانتظار التفعيل
          </span>
        ) : (
          effects.slice(0, 4).map((eff) => {
            const startMs = Date.parse(eff.startsAt);
            const isScheduled = Number.isFinite(startMs) && startMs > nowMs;
            const countdown = isScheduled ? null : formatRemainingCountdownAr(eff.endsAt, nowMs);
            const isToggl = TOGGL_HUD_EFFECT_KINDS.has(eff.kind);
            const isExhausted = eff.kind === 'arm_timed_qi_boost' && (eff.remainingQi ?? 0) <= 0;
            return (
              <span
                key={eff.id}
                title={describeActiveShopEffectAr(eff)}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: isExhausted
                    ? 'var(--hairline)'
                    : isScheduled
                      ? 'var(--gold-border)'
                      : isToggl
                        ? 'var(--jade-border)'
                        : 'var(--hairline-strong)',
                  color: isExhausted ? 'var(--ink-muted)' : 'var(--ink)',
                }}
              >
                <span>{eff.title}</span>
                {eff.remaining !== null && eff.originalCharges !== null && eff.originalCharges > 1 ? (
                  <bdi dir="ltr" className="tabular text-[10px]" style={{ color: 'var(--jade)' }}>
                    {eff.remaining}/{eff.originalCharges}
                  </bdi>
                ) : null}
                {isScheduled ? (
                  <span className="text-[10px] font-bold" style={{ color: 'var(--gold)' }}>
                    مجدول
                  </span>
                ) : countdown ? (
                  <span className="tabular inline-flex items-center gap-0.5 text-[10px]" style={{ color: 'var(--gold)' }}>
                    <IconClock size={10} />
                    <span>{countdown}</span>
                  </span>
                ) : null}
              </span>
            );
          })
        )}
        {effects.length > 4 ? (
          <span className="tabular text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
            <bdi dir="ltr">+{effects.length - 4}</bdi> أخرى
          </span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={openShopInventory}
        className="ct-surface-btn tap-target inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold"
      >
        <span>المخزن</span>
        <span
          className="tabular rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
          style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
        >
          <bdi dir="ltr">{inventoryCount}</bdi>
        </span>
      </button>
    </section>
  );
}
