'use client';

import { useMemo, useState } from 'react';
import { IconCheck, IconShield, IconSparkles } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import type { InnerWorldSnapshot } from '@/client/types/bootstrap';
import {
  evaluateFoundationEligibility,
  FLEDGLING_SPECTRUM,
  IMMORTAL_POTENTIALS,
  type FoundationEligibilityResult,
} from '@/domain/inner-world';
import { formatNumber } from '@/domain/i18n/ar';
import type { InnerWorldConfig } from '@/domain/types';

interface Props {
  open: boolean;
  onClose: () => void;
  innerWorld: InnerWorldSnapshot;
  rank: number;
  initialTab?: 'fledgling' | 'immortal';
  /** Optional unsaved draft config from Settings so users preview live threshold changes */
  previewConfig?: InnerWorldConfig | null;
}

export function FoundationGuideDialog({
  open,
  onClose,
  innerWorld,
  rank,
  initialTab,
  previewConfig,
}: Props) {
  const [tab, setTab] = useState<'fledgling' | 'immortal'>(
    initialTab ?? (rank >= 33 ? 'immortal' : 'fledgling')
  );

  // Re-evaluate live if Settings passed a draft previewConfig and metrics are present
  const liveEligibility: FoundationEligibilityResult = useMemo(() => {
    if (previewConfig && innerWorld.eligibility.metrics) {
      return evaluateFoundationEligibility(innerWorld.eligibility.metrics, previewConfig);
    }
    return innerWorld.eligibility;
  }, [innerWorld.eligibility, previewConfig]);

  if (!open) return null;

  const isPreview = Boolean(previewConfig);
  const lockedFledgling = innerWorld.fledglingColorLevel;
  const lockedImmortal = innerWorld.immortalPotentialTier;
  const costFledgling = previewConfig?.refine_cost_per_delta_fledgling ?? innerWorld.refineCostPerDeltaFledgling;
  const costImmortal = previewConfig?.refine_cost_per_delta_immortal ?? innerWorld.refineCostPerDeltaImmortal;

  const fledglingPillars = liveEligibility.fledglingPillars ?? [];
  const immortalPillars = liveEligibility.immortalPillars ?? [];
  const rawFledglingEarned = fledglingPillars.reduce((s, p) => s + p.points, 0);
  const rawFledglingTotal = 1 + rawFledglingEarned;
  const cappedFledgling = Math.min(8, rawFledglingTotal);

  const rawImmortalEarned = immortalPillars.reduce((s, p) => s + p.points, 0);
  const cappedImmortal = Math.min(9, 1 + rawImmortalEarned);

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="دليل التأسيس وبوابات السقف"
      subtitle="شرح تفصيلي لنظام ألوان الناشئ (8 ألوان) وإمكانية الخالد (9 درجات) وإعادة صقل الأساس"
      maxWidth={740}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="tap-target rounded-xl px-5 py-2 text-xs font-bold"
          style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
        >
          فهمت — إغلاق
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Preview Notice when launched from unsaved Settings draft */}
        {isPreview ? (
          <div
            className="rounded-xl border px-3.5 py-2.5 text-[11px] font-medium"
            style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)', color: 'var(--ink)' }}
          >
            معاينة حية بناءً على تعديلاتك الحالية في الإعدادات (قبل الحفظ).
          </div>
        ) : null}

        {/* What is Refine Foundation? */}
        <div
          className="rounded-2xl border p-3.5 leading-relaxed"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
            <IconSparkles size={14} style={{ color: 'var(--gold)' }} />
            <span>ما فائدة «إعادة صقل الأساس»؟</span>
          </div>
          <p className="m-0 mt-1 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
            عندما تخترق مرتبة <strong>الناشئ (رتبة 23)</strong> أو <strong>الخالد (رتبة 33)</strong> يتثبّت أساسك
            عند اللون أو الدرجة التي حققتها وقت الاختراق، ويحدد ذلك أعلى مرتبة يمكنك الوصول إليها لاحقاً.
            إذا اخترقت مبكراً بلون أقل ثم حسّنت التزامك ومعالم عالمك، يمنحك خيار <strong>«إعادة صقل الأساس»</strong>{' '}
            إمكانية ترقية أساسك المثبّت إلى مستواك المؤهل الجديد مقابل{' '}
            <strong dir="ltr" className="tabular inline-block">{formatNumber(costFledgling)}</strong> جوهر لكل درجة في الناشئ
            و<strong dir="ltr" className="tabular inline-block">{formatNumber(costImmortal)}</strong> جوهر لكل درجة في الخالد.
          </p>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="أقسام دليل الأساس"
          className="grid grid-cols-2 gap-1.5 rounded-xl border p-1"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'fledgling'}
            onClick={() => setTab('fledgling')}
            className="tap-target rounded-lg px-3 py-2 text-xs font-bold transition-colors"
            style={{
              background: tab === 'fledgling' ? 'var(--jade)' : 'transparent',
              color: tab === 'fledgling' ? 'var(--jade-contrast)' : 'var(--ink-muted)',
            }}
          >
            طيف الناشئ (8 ألوان · رتبة 23)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'immortal'}
            onClick={() => setTab('immortal')}
            className="tap-target rounded-lg px-3 py-2 text-xs font-bold transition-colors"
            style={{
              background: tab === 'immortal' ? 'var(--gold)' : 'transparent',
              color: tab === 'immortal' ? '#1B1404' : 'var(--ink-muted)',
            }}
          >
            إمكانية الخالد (9 درجات · رتبة 33)
          </button>
        </div>

        {tab === 'fledgling' ? (
          <div className="space-y-4">
            {/* Live Pillar Scorecard */}
            <div
              className="space-y-2.5 rounded-2xl border p-3.5"
              style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold" style={{ color: 'var(--ink)' }}>
                  حساب نقاطك الحالية في طيف الناشئ
                </span>
                <span
                  className="tabular rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                >
                  المؤهل:{' '}
                  <span dir="ltr" className="inline-block">
                    {cappedFledgling}/8
                  </span>
                  {rawFledglingTotal > 8 ? ' (بسقف 8)' : ''}
                </span>
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                تبدأ تلقائياً بنقطة <strong>1 (أحمر)</strong> + نقاط الأركان أدناه بحد أقصى <strong>8/8</strong>
                {lockedFledgling !== null ? (
                  <>
                    {' '}
                    · المثبّت حالياً: <strong dir="ltr" className="inline-block">{lockedFledgling}/8</strong>
                  </>
                ) : null}
              </div>

              {fledglingPillars.length > 0 ? (
                <div className="space-y-1.5">
                  {fledglingPillars.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      style={{
                        background: p.met ? 'var(--jade-wash)' : 'var(--surface)',
                        borderColor: p.met ? 'var(--jade-border)' : 'var(--hairline)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink)' }}>
                          {p.met ? <IconCheck size={13} style={{ color: 'var(--jade)' }} /> : null}
                          <span>{p.labelAr}</span>
                        </div>
                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          الحالي: <strong style={{ color: 'var(--ink)' }}><bdi>{p.currentLabelAr}</bdi></strong> · الهدف:{' '}
                          <bdi>{p.targetLabelAr}</bdi>
                        </div>
                      </div>
                      <span
                        dir="ltr"
                        className="tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          background: p.points > 0 ? 'var(--jade)' : 'var(--surface-lift)',
                          color: p.points > 0 ? 'var(--jade-contrast)' : 'var(--ink-muted)',
                        }}
                      >
                        +{p.points}/{p.maxPoints}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  اعمل مزامنة لتحديث تفاصيل الأركان الحية.
                </div>
              )}
            </div>

            {/* 8-Color Spectrum Table (responsive cards on <sm, table on >=sm) */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
                <IconShield size={14} style={{ color: 'var(--jade)' }} />
                <span>جدول الألوان الثمانية وسقف كل لون</span>
              </div>
              <div className="space-y-1.5">
                {FLEDGLING_SPECTRUM.map((spec) => {
                  const isLockedHere = lockedFledgling === spec.level;
                  const isEligibleHere = liveEligibility.eligibleFledglingColor === spec.level;
                  const unlocked = spec.level <= liveEligibility.eligibleFledglingColor;
                  return (
                    <div
                      key={spec.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      style={{
                        background: isEligibleHere || isLockedHere ? 'var(--surface-lift)' : 'var(--surface)',
                        borderColor: isEligibleHere || isLockedHere ? spec.hex : 'var(--hairline)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ background: spec.hex }}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
                            <span>{spec.nameAr}</span>
                            <span dir="ltr" className="tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                              ({spec.level}/8)
                            </span>
                            {isLockedHere ? (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                              >
                                مثبّت
                              </span>
                            ) : null}
                            {isEligibleHere ? (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                              >
                                مؤهّل الآن
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            {spec.horizonDescAr}
                          </div>
                        </div>
                      </div>
                      <span
                        className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                        style={{
                          background: unlocked ? 'var(--jade-wash)' : 'var(--surface-lift)',
                          borderColor: unlocked ? 'var(--jade-border)' : 'var(--hairline)',
                          color: unlocked ? 'var(--jade)' : 'var(--ink-muted)',
                        }}
                      >
                        {spec.ceilingLabelAr}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Immortal Live Pillar Scorecard */}
            <div
              className="space-y-2.5 rounded-2xl border p-3.5"
              style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold" style={{ color: 'var(--ink)' }}>
                  حساب نقاطك الحالية في إمكانية الخالد
                </span>
                <span
                  className="tabular rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                >
                  المؤهل:{' '}
                  <span dir="ltr" className="inline-block">
                    {cappedImmortal}/9
                  </span>
                </span>
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                تبدأ تلقائياً بدرجة <strong>1</strong> + نقاط الأركان أدناه لتصل حتى <strong>9 (الأسطورية)</strong>.
                {lockedFledgling !== null && lockedFledgling < 8 ? (
                  <>
                    {' '}
                    ملاحظة: ركن «أحمر دموي (+2)» يقرأ طيف الناشئ <strong>المثبّت</strong> حالياً (
                    <span dir="ltr" className="inline-block">{lockedFledgling}/8</span>) حتى تُعيد صقله إلى 8/8.
                  </>
                ) : (
                  <> قبل رتبة 23 يُحتسب ركن «أحمر دموي (+2)» تلقائياً من أهليتك الحية لطيف الناشئ.</>
                )}
              </div>

              {immortalPillars.length > 0 ? (
                <div className="space-y-1.5">
                  {immortalPillars.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      style={{
                        background: p.met ? 'var(--gold-wash)' : 'var(--surface)',
                        borderColor: p.met ? 'var(--gold-border)' : 'var(--hairline)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink)' }}>
                          {p.met ? <IconCheck size={13} style={{ color: 'var(--gold)' }} /> : null}
                          <span>{p.labelAr}</span>
                        </div>
                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          الحالي: <strong style={{ color: 'var(--ink)' }}><bdi>{p.currentLabelAr}</bdi></strong> · الهدف:{' '}
                          <bdi>{p.targetLabelAr}</bdi>
                        </div>
                      </div>
                      <span
                        dir="ltr"
                        className="tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          background: p.points > 0 ? 'var(--gold)' : 'var(--surface-lift)',
                          color: p.points > 0 ? '#1B1404' : 'var(--ink-muted)',
                        }}
                      >
                        +{p.points}/{p.maxPoints}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* 9-Tier Immortal Table */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
                <IconShield size={14} style={{ color: 'var(--gold)' }} />
                <span>جدول درجات الخالد التسع وسقف كل درجة</span>
              </div>
              <div className="space-y-1.5">
                {IMMORTAL_POTENTIALS.map((pot) => {
                  const isLockedHere = lockedImmortal === pot.tier;
                  const isEligibleHere = liveEligibility.eligibleImmortalPotential === pot.tier;
                  const unlocked = pot.tier <= liveEligibility.eligibleImmortalPotential;
                  return (
                    <div
                      key={pot.tier}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      style={{
                        background: isEligibleHere || isLockedHere ? 'var(--surface-lift)' : 'var(--surface)',
                        borderColor: isEligibleHere || isLockedHere ? 'var(--gold)' : 'var(--hairline)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          dir="ltr"
                          className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold"
                          style={{
                            background: unlocked ? 'var(--gold)' : 'var(--surface-lift)',
                            borderColor: unlocked ? 'var(--gold)' : 'var(--hairline)',
                            color: unlocked ? '#1B1404' : 'var(--ink-muted)',
                          }}
                        >
                          {pot.tier}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
                            <span>{pot.labelAr}</span>
                            {isLockedHere ? (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                              >
                                مثبّت
                              </span>
                            ) : null}
                            {isEligibleHere ? (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                              >
                                مؤهّل الآن
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            {pot.noteAr}
                          </div>
                        </div>
                      </div>
                      <span
                        className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                        style={{
                          background: unlocked ? 'var(--gold-wash)' : 'var(--surface-lift)',
                          borderColor: unlocked ? 'var(--gold-border)' : 'var(--hairline)',
                          color: unlocked ? 'var(--gold)' : 'var(--ink-muted)',
                        }}
                      >
                        {pot.ceilingLabelAr}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppDialog>
  );
}
