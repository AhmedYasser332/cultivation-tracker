'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconShield, IconSparkles } from '@/client/components/icons';
import type { InnerWorldSnapshot } from '@/client/types/bootstrap';
import { FLEDGLING_SPECTRUM, IMMORTAL_POTENTIALS } from '@/domain/inner-world';
import { formatNumber } from '@/domain/i18n/ar';

interface Props {
  innerWorld: InnerWorldSnapshot;
  rank: number;
  worldEssence: number;
  isOffline: boolean;
  onRefined: () => Promise<void>;
  pushToast: (text: string, tone?: 'success' | 'warning' | 'danger' | 'info') => void;
}

export function InnerWorldBalancePanel({
  innerWorld,
  rank,
  worldEssence,
  isOffline,
  onRefined,
  pushToast,
}: Props) {
  const [refining, setRefining] = useState<'fledgling' | 'immortal' | null>(null);
  const { equilibrium, passives, eligibility } = innerWorld;

  // Three-Path Triangle geometry (adapted from w06)
  const cx = 110;
  const cy = 96;
  const maxR = 64;
  const pt = (angleDeg: number, pct: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    const r = (Math.max(12, Math.min(100, pct)) / 100) * maxR;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const vQi = pt(-90, equilibrium.qi);
  const vBody = pt(30, equilibrium.body);
  const vSoul = pt(150, equilibrium.soul);
  const outerQi = pt(-90, 100);
  const outerBody = pt(30, 100);
  const outerSoul = pt(150, 100);

  const lockedFledgling = innerWorld.fledglingColorLevel;
  const lockedImmortal = innerWorld.immortalPotentialTier;

  const canRefineFledgling =
    rank >= 23 &&
    lockedFledgling !== null &&
    lockedFledgling < 8 &&
    eligibility.eligibleFledglingColor > lockedFledgling;
  const fledglingTarget = eligibility.eligibleFledglingColor;
  const fledglingRefineCost =
    canRefineFledgling && lockedFledgling !== null
      ? (fledglingTarget - lockedFledgling) * innerWorld.refineCostPerDeltaFledgling
      : 0;

  const canRefineImmortal =
    rank >= 33 &&
    lockedImmortal !== null &&
    lockedImmortal < 9 &&
    eligibility.eligibleImmortalPotential > lockedImmortal;
  const immortalTarget = eligibility.eligibleImmortalPotential;
  const immortalRefineCost =
    canRefineImmortal && lockedImmortal !== null
      ? (immortalTarget - lockedImmortal) * innerWorld.refineCostPerDeltaImmortal
      : 0;

  async function handleRefine(gate: 'fledgling' | 'immortal', targetLevel: number) {
    if (refining || isOffline) return;
    setRefining(gate);
    try {
      const res = await apiFetchJson<{
        fromLevel?: number;
        toLevel?: number;
        essenceCost?: number;
      }>('/api/inner-world/refine-foundation', {
        method: 'POST',
        idempotencyIntent: `iw-refine:${gate}:${targetLevel}`,
        body: { gate, targetLevel },
      });
      pushToast(
        gate === 'fledgling'
          ? `تمت إعادة صقل طيف الناشئ بنجاح إلى المستوى ${res.toLevel ?? targetLevel}`
          : `تمت إعادة صقل إمكانية الخالد بنجاح إلى المستوى ${res.toLevel ?? targetLevel}`,
        'success'
      );
      await onRefined();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'INSUFFICIENT_ESSENCE') {
          pushToast('جوهر العالم غير كافٍ لإعادة صقل الأساس حالياً', 'warning');
        } else if (err.payload.error === 'HORIZON_LOCKED') {
          pushToast('لم تكتمل شروط الأداء الحقيقية لهذا المستوى بعد', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      } else {
        pushToast('تعذرت إعادة صقل الأساس', 'danger');
      }
    } finally {
      setRefining(null);
    }
  }

  const activeFledglingDef = FLEDGLING_SPECTRUM.find(
    (s) => s.level === (lockedFledgling ?? eligibility.eligibleFledglingColor)
  );
  const activeImmortalDef = IMMORTAL_POTENTIALS.find(
    (p) => p.tier === (lockedImmortal ?? eligibility.eligibleImmortalPotential)
  );

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Three-Path Equilibrium Triangle (w06) */}
      <section
        aria-label="توازن المسارات الثلاثة"
        className="rounded-2xl border p-4"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
              مثلث اتزان المسارات الثلاثة
            </h3>
            <p className="m-0 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              تناسق التشي والجسد (50T خلية) والروح
            </p>
          </div>
          <span
            className="tabular rounded-full px-2.5 py-1 text-xs font-bold"
            style={{
              background: equilibrium.equilibriumPct >= 80 ? 'var(--jade-wash)' : 'var(--gold-wash)',
              color: equilibrium.equilibriumPct >= 80 ? 'var(--jade)' : 'var(--gold)',
            }}
          >
            اتزان <bdi dir="ltr">{equilibrium.equilibriumPct}%</bdi>
          </span>
        </div>

        <div className="mt-2 flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
          <svg
            viewBox="0 0 220 176"
            className="h-40 w-48 shrink-0"
            role="img"
            aria-label={`التشي ${equilibrium.qi}%، الجسد ${equilibrium.body}%، الروح ${equilibrium.soul}%`}
          >
            {/* Outer & mid guides */}
            <polygon
              points={`${outerQi.x},${outerQi.y} ${outerBody.x},${outerBody.y} ${outerSoul.x},${outerSoul.y}`}
              fill="none"
              stroke="var(--hairline-strong)"
              strokeWidth="1.2"
            />
            {[0.66, 0.33].map((k) => {
              const p1 = pt(-90, k * 100);
              const p2 = pt(30, k * 100);
              const p3 = pt(150, k * 100);
              return (
                <polygon
                  key={k}
                  points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
                  fill="none"
                  stroke="var(--hairline)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}
            {/* Axes */}
            <line x1={cx} y1={cy} x2={outerQi.x} y2={outerQi.y} stroke="var(--hairline)" strokeWidth="1" />
            <line x1={cx} y1={cy} x2={outerBody.x} y2={outerBody.y} stroke="var(--hairline)" strokeWidth="1" />
            <line x1={cx} y1={cy} x2={outerSoul.x} y2={outerSoul.y} stroke="var(--hairline)" strokeWidth="1" />
            {/* Filled live triangle */}
            <polygon
              points={`${vQi.x},${vQi.y} ${vBody.x},${vBody.y} ${vSoul.x},${vSoul.y}`}
              fill="var(--jade)"
              fillOpacity="0.22"
              stroke="var(--jade)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx={vQi.x} cy={vQi.y} r="4" fill="var(--jade)" />
            <circle cx={vBody.x} cy={vBody.y} r="4" fill="var(--gold)" />
            <circle cx={vSoul.x} cy={vSoul.y} r="4" fill="var(--ink)" />
            {/* Axis labels */}
            <text x={cx} y={18} textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="700">
              التشي ({equilibrium.qi}%)
            </text>
            <text x={182} y={154} textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="700">
              الجسد ({equilibrium.body}%)
            </text>
            <text x={38} y={154} textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="700">
              الروح ({equilibrium.soul}%)
            </text>
          </svg>

          <div className="w-full flex-1 space-y-2 text-xs">
            <div className="rounded-xl border p-2.5" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--ink-muted)' }}>مضاعف سعة الاستضافة</span>
                <strong className="tabular" style={{ color: 'var(--jade)' }}>
                  <span dir="ltr" className="inline-block whitespace-nowrap">×{passives.hostingMult.toFixed(2)}</span>
                </strong>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                <span>فيض الأحياء:</span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                  <span dir="ltr" className="inline-block font-semibold" style={{ color: 'var(--jade)' }}>+{passives.livingQiPct}%</span>
                  <span>Qi</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                  <span dir="ltr" className="inline-block font-semibold" style={{ color: 'var(--gold)' }}>+{passives.livingStonesPct}%</span>
                  <span>حجر</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                  <span dir="ltr" className="inline-block font-semibold" style={{ color: 'var(--jade)' }}>+{passives.livingEssencePct}%</span>
                  <span>جوهر</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded-lg border px-2.5 py-1.5" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div style={{ color: 'var(--ink-muted)' }}>مكافأة التشي</div>
                <div className="tabular mt-0.5 flex items-baseline gap-1">
                  <strong style={{ color: 'var(--jade)' }}>
                    <span dir="ltr" className="inline-block whitespace-nowrap">+{passives.totalQiBonusPct}%</span>
                  </strong>
                  <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>من 8%</span>
                </div>
              </div>
              <div className="rounded-lg border px-2.5 py-1.5" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div style={{ color: 'var(--ink-muted)' }}>مكافأة الأحجار</div>
                <div className="tabular mt-0.5 flex items-baseline gap-1">
                  <strong style={{ color: 'var(--gold)' }}>
                    <span dir="ltr" className="inline-block whitespace-nowrap">+{passives.totalStonesBonusPct}%</span>
                  </strong>
                  <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>من 5%</span>
                </div>
              </div>
              <div className="rounded-lg border px-2.5 py-1.5" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div style={{ color: 'var(--ink-muted)' }}>فيض الجوهر</div>
                <div className="tabular mt-0.5 flex items-baseline gap-1">
                  <strong style={{ color: 'var(--jade)' }}>
                    <span dir="ltr" className="inline-block whitespace-nowrap">+{passives.totalEssenceBonusPct}%</span>
                  </strong>
                  <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>من 30%</span>
                </div>
              </div>
              <div className="rounded-lg border px-2.5 py-1.5" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div style={{ color: 'var(--ink-muted)' }}>تخفيف المحنة والداو</div>
                <div className="tabular mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 font-bold" style={{ color: 'var(--ink)' }}>
                  <span dir="ltr" className="inline-block whitespace-nowrap">-{passives.tribulationReliefPct}%</span>
                  <span aria-hidden="true" style={{ color: 'var(--ink-muted)' }}>·</span>
                  <span className="whitespace-nowrap text-[10px] font-semibold">
                    داو <span dir="ltr" className="inline-block">+{passives.daoCapBonusPct}%</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Foundation Gates (Rank 23 Fledgling 8-Color & Rank 33 Immortal 9-Tier) */}
      <section
        aria-label="بوابات التأسيس والآفاق"
        className="space-y-3 rounded-2xl border p-4"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <IconShield size={16} style={{ color: 'var(--gold)' }} />
            <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
              {rank >= 33 ? 'إمكانية الخالد (9 درجات)' : 'أساس الناشئ الطيفي (8 ألوان)'}
            </h3>
          </div>
          {!innerWorld.foundationGatesEnabled ? (
            <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--surface)', color: 'var(--ink-muted)' }}>
              بوابة السقف معطلة
            </span>
          ) : null}
        </div>

        {/* Fledgling Spectrum Block (Preview before 23, Active/Refinable 23..32) */}
        {rank < 33 ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>
                {rank < 23 ? 'الطيف المؤهل عند بلوغ الناشئ (رتبة 23):' : 'الطيف المثبّت حالياً:'}
              </span>
              {activeFledglingDef ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold"
                  style={{ borderColor: activeFledglingDef.hex, color: 'var(--ink)', background: 'var(--surface)' }}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: activeFledglingDef.hex }} />
                  <span>
                    {activeFledglingDef.nameAr} (<bdi dir="ltr">{activeFledglingDef.level}/8</bdi>)
                  </span>
                </span>
              ) : null}
            </div>

            {/* 8-color visual bar */}
            <div className="grid grid-cols-8 gap-1">
              {FLEDGLING_SPECTRUM.map((spec) => {
                const currentLv = lockedFledgling ?? eligibility.eligibleFledglingColor;
                const lit = spec.level <= currentLv;
                const eligibleLit = spec.level <= eligibility.eligibleFledglingColor;
                return (
                  <div
                    key={spec.id}
                    title={`${spec.nameAr} — سقف ${spec.ceilingLabelAr}`}
                    className="h-2.5 rounded-full transition-opacity"
                    style={{
                      background: spec.hex,
                      opacity: lit ? 1 : eligibleLit ? 0.45 : 0.16,
                    }}
                  />
                );
              })}
            </div>

            {activeFledglingDef ? (
              <div className="rounded-xl border px-3 py-2 text-[11px]" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                  السقف المتاح: {activeFledglingDef.ceilingLabelAr}
                </div>
                <p className="m-0 mt-0.5 leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  {activeFledglingDef.horizonDescAr}
                </p>
              </div>
            ) : null}

            {eligibility.fledglingProgressAr.length > 0 && (lockedFledgling ?? 0) < 8 ? (
              <ul className="m-0 list-disc space-y-1 ps-4 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                {eligibility.fledglingProgressAr.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}

            {canRefineFledgling ? (
              <button
                type="button"
                disabled={refining !== null || isOffline || worldEssence < fledglingRefineCost}
                onClick={() => handleRefine('fledgling', fledglingTarget)}
                className="tap-target flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                <IconSparkles size={14} />
                <span>
                  {refining === 'fledgling'
                    ? 'جارٍ إعادة الصقل...'
                    : `إعادة صقل الأساس إلى اللون ${fledglingTarget}/8 (${formatNumber(fledglingRefineCost)} جوهر)`}
                </span>
              </button>
            ) : rank >= 23 && lockedFledgling !== null && lockedFledgling < 8 ? (
              <div className="flex items-start gap-1.5 rounded-xl border px-3 py-2 text-[11px]" style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)', color: 'var(--ink)' }}>
                <IconAlert size={14} className="mt-0.5 shrink-0" style={{ color: 'var(--gold)' }} />
                <span>حقّق معايير الأداء أعلاه أولاً لتفعيل خيار «إعادة صقل الأساس» وفتح المراتب التالية.</span>
              </div>
            ) : null}
          </div>
        ) : (
          /* Immortal Potential Block (Rank 33+) */
          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>إمكانية الخالد المثبّتة:</span>
              {activeImmortalDef ? (
                <span className="rounded-full px-2.5 py-0.5 font-bold" style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}>
                  {activeImmortalDef.labelAr} (<bdi dir="ltr">{activeImmortalDef.tier}/9</bdi>)
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-9 gap-1">
              {IMMORTAL_POTENTIALS.map((tier) => {
                const cur = lockedImmortal ?? eligibility.eligibleImmortalPotential;
                const lit = tier.tier <= cur;
                return (
                  <div
                    key={tier.tier}
                    title={`${tier.labelAr} — ${tier.ceilingLabelAr}`}
                    className="flex h-6 items-center justify-center rounded-md border text-[10px] font-bold tabular"
                    style={{
                      background: lit ? 'var(--gold)' : 'var(--surface)',
                      borderColor: lit ? 'var(--gold)' : 'var(--hairline)',
                      color: lit ? '#1B1404' : 'var(--ink-muted)',
                    }}
                  >
                    {tier.tier}
                  </div>
                );
              })}
            </div>

            {activeImmortalDef ? (
              <div className="rounded-xl border px-3 py-2 text-[11px]" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
                <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                  السقف المتاح: {activeImmortalDef.ceilingLabelAr}
                </div>
                <p className="m-0 mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                  {activeImmortalDef.noteAr}
                </p>
              </div>
            ) : null}

            {eligibility.immortalProgressAr.length > 0 && (lockedImmortal ?? 0) < 9 ? (
              <ul className="m-0 list-disc space-y-1 ps-4 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                {eligibility.immortalProgressAr.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}

            {canRefineImmortal ? (
              <button
                type="button"
                disabled={refining !== null || isOffline || worldEssence < immortalRefineCost}
                onClick={() => handleRefine('immortal', immortalTarget)}
                className="tap-target flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                style={{ background: 'var(--gold)', color: '#1B1404' }}
              >
                <IconSparkles size={14} />
                <span>
                  {refining === 'immortal'
                    ? 'جارٍ إعادة الصقل...'
                    : `إعادة صقل إمكانية الخالد إلى ${immortalTarget}/9 (${formatNumber(immortalRefineCost)} جوهر)`}
                </span>
              </button>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
