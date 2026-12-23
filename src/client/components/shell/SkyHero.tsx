'use client';

import { useState } from 'react';
import {
  IconAlert,
  IconPalette,
  IconPanelRight,
  IconPlus,
  IconRefresh,
  IconSparkles,
} from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import { computeRealmProgress, FLEDGLING_SPECTRUM } from '@/domain/realms';

export function SkyHero({
  onToggleMobileAtlas,
  mobileAtlasOpen,
}: {
  onToggleMobileAtlas: () => void;
  mobileAtlasOpen: boolean;
}) {
  const {
    data,
    syncing,
    triggerSync,
    activeTab,
    atlasState,
    cycleAtlasState,
    setOverlay,
    isOffline,
  } = useCultivation();

  const [curveMode, setCurveMode] = useState<'qi' | 'stones'>('qi');

  if (!data) return null;

  const { accountState, realmProgress, settings, syncStatus, effectiveDaoHeart, activeEffects } = data;
  const currentRealm = realmProgress.currentRealm;
  const nextRealm = realmProgress.nextRealm;

  const pct = Math.max(0, Math.min(100, Math.round(realmProgress.progressPct)));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  const effectiveDhScore = effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score;
  const pillActive = Boolean(activeEffects?.bottleneck_pill_active);
  const pillProgress = pillActive
    ? computeRealmProgress(
        Number(accountState.cumulative_qi) + 200,
        accountState.current_realm_rank,
        data.realms,
        settings.progression.realm_pacing_scale
      )
    : realmProgress;
  const effectiveCanBreakthrough = pillProgress.canBreakthrough;
  const effectiveReadyCount = pillProgress.readyBreakthroughCount;
  const requiredDhForBreakthrough = Math.max(
    0,
    settings.progression.min_breakthrough_dao_heart - (pillActive ? 10 : 0)
  );
  const daoHeartBlocked =
    settings.progression.require_dao_heart_for_breakthrough &&
    effectiveDhScore < requiredDhForBreakthrough;

  const fledglingSpectrum = realmProgress.fledglingSpectrum;
  const isApexRank = realmProgress.isApex;

  const formatMult = (m: number) => String(Number(m.toFixed(2)));
  const formatBracketMark = (minutes: number) =>
    minutes < 60 ? `${minutes}د` : `${Number((minutes / 60).toFixed(1))}س`;

  // Dynamically derive ladder bars straight from active settings (Qi or Stones)
  const activeBrackets =
    curveMode === 'qi' ? settings.toggl.qi_brackets : settings.toggl.stone_brackets;
  const ladderBars = activeBrackets
    .filter((b) => b.end_min !== null)
    .map((b) => ({
      key: `${b.start_min}-${b.end_min}`,
      label: formatBracketMark(b.end_min!),
      rangeLabel: `${formatBracketMark(b.start_min)}–${formatBracketMark(b.end_min!)}`,
      mult: b.mult,
    }));
  const maxMult = Math.max(...ladderBars.map((b) => b.mult), 1);
  const taperBracket = activeBrackets.find((b) => b.end_min === null);

  return (
    <header
      className="relative overflow-hidden"
      style={{ background: 'var(--sky-bg)', color: 'var(--sky-ink)' }}
    >
      <div
        className={`mx-auto max-w-5xl px-4 pt-3 sm:px-6 sm:pt-4 ${
          activeTab !== 'sanctum' ? 'pb-4 md:pb-8' : 'pb-8 sm:pb-10'
        }`}
      >
        {/* Top Utility Strip — mobile row 1: brand + Atlas toggle; row 2: 3 action pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4">
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="font-display text-lg font-bold tracking-normal"
                style={{ color: 'var(--sky-ink)' }}
              >
                محراب الصقل
              </span>
              <span
                className="rounded-full border px-2 py-0.5 text-xs tabular"
                style={{
                  borderColor: 'var(--sky-border)',
                  background: 'var(--sky-surface)',
                  color: 'var(--sky-gold)',
                }}
              >
                <bdi dir="ltr">#{currentRealm.rank}/39</bdi>
              </span>
              {activeEffects?.equipped_dao_title ? (
                <span
                  className="hidden truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold sm:inline-block"
                  style={{
                    borderColor: 'var(--sky-gold)',
                    background: 'var(--sky-surface)',
                    color: 'var(--sky-gold)',
                  }}
                >
                  {activeEffects.equipped_dao_title}
                </span>
              ) : null}
            </div>

            {/* Mobile Collapsible Sky Atlas Strip Toggle (inline on Row 1, zero orphan row) */}
            <button
              type="button"
              onClick={onToggleMobileAtlas}
              aria-expanded={mobileAtlasOpen}
              aria-label="إظهار أو إخفاء أطلس المراتب"
              className="ct-sky-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium lg:hidden"
              style={{
                color: mobileAtlasOpen ? 'var(--sky-accent)' : undefined,
              }}
            >
              <IconPanelRight size={15} />
              <span>الأطلس</span>
            </button>
          </div>

          <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
            <div className="inline-flex items-center">
              <button
                type="button"
                disabled={syncing || isOffline}
                onClick={() => void triggerSync()}
                aria-label="مزامنة فورية الآن"
                title={`مزامنة فورية الآن — حصة Toggl: ${syncStatus.togglBudgetUsed}/${syncStatus.togglBudgetLimit}`}
                className="ct-sky-btn tap-target inline-flex min-w-[44px] items-center justify-center rounded-s-xl border border-e-0 px-2.5 py-2 text-xs font-semibold disabled:opacity-50"
                style={{ color: 'var(--sky-accent)' }}
              >
                <IconRefresh size={16} className={syncing ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={() => setOverlay('diagnostics')}
                aria-label="فتح مركز المزامنة والتشخيص"
                className="ct-sky-btn tap-target inline-flex items-center gap-1.5 rounded-e-xl border px-2.5 py-2 text-xs font-medium sm:px-3"
              >
                <span>المزامنة</span>
                <span
                  className="tabular rounded-md px-1.5 py-0.5 text-[11px]"
                  style={{ background: 'var(--sky-bg)', color: 'var(--sky-accent)' }}
                >
                  <bdi dir="ltr">
                    {syncStatus.togglBudgetUsed}/{syncStatus.togglBudgetLimit}
                  </bdi>
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOverlay('themes')}
              aria-label="الثيمات (12)"
              className="ct-sky-btn tap-target inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium sm:gap-1.5 sm:px-3"
            >
              <IconPalette size={15} />
              <span className="hidden sm:inline">الثيمات</span>
              <span className="tabular text-[11px]" style={{ color: 'var(--sky-muted)' }}>
                (12)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOverlay('manual')}
              disabled={isOffline}
              className="tap-target inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold disabled:opacity-50 sm:gap-1.5 sm:px-3"
              style={{
                background: 'var(--jade)',
                color: 'var(--jade-contrast)',
              }}
            >
              <IconPlus size={15} />
              <span>تسجيل يدوي</span>
            </button>

            {/* Desktop 3-state Atlas Toggle */}
            <button
              type="button"
              onClick={cycleAtlasState}
              aria-label="تبديل لوحة أطلس المراتب"
              title={
                atlasState === 'expanded'
                  ? 'تصغير أطلس المراتب'
                  : atlasState === 'collapsed'
                    ? 'إخفاء أطلس المراتب'
                    : 'إظهار أطلس المراتب'
              }
              className="ct-sky-btn tap-target hidden items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs lg:inline-flex"
              style={{
                color: atlasState === 'hidden' ? 'var(--sky-muted)' : 'var(--sky-accent)',
              }}
            >
              <IconPanelRight size={16} />
              <span>
                {atlasState === 'expanded'
                  ? 'الأطلس'
                  : atlasState === 'collapsed'
                    ? 'مصغّر'
                    : 'إظهار الأطلس'}
              </span>
            </button>
          </div>
        </div>

        {/* Main Hero Grid: collapse on mobile for non-sanctum tabs so content starts above the fold */}
        <div
          className={`${
            activeTab !== 'sanctum' ? 'hidden md:grid' : 'grid'
          } grid-cols-1 items-center gap-6 md:grid-cols-[auto_1fr_auto]`}
        >
          {/* Circular Qi Meridian Ring */}
          <div className="flex flex-col items-center">
            <div className="relative flex h-36 w-36 items-center justify-center">
              <svg viewBox="0 0 144 144" className="h-36 w-36 -rotate-90">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="var(--sky-border)"
                  strokeWidth="8"
                />
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke={isApexRank ? 'var(--sky-gold)' : 'var(--sky-accent)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{ transition: 'stroke-dashoffset 400ms ease' }}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                <span className="tabular text-2xl font-bold" style={{ color: 'var(--sky-ink)' }}>
                  <bdi dir="ltr">{pct}%</bdi>
                </span>
                {!isApexRank && realmProgress.stepDelta !== null ? (
                  <span className="tabular text-[11px] font-medium" style={{ color: 'var(--sky-muted)' }}>
                    <bdi dir="ltr">
                      {formatNumber(realmProgress.currentInRealm)} / {formatNumber(realmProgress.stepDelta)}
                    </bdi>
                  </span>
                ) : (
                  <span className="text-[11px] font-medium" style={{ color: 'var(--sky-gold)' }}>
                    قمة المراتب
                  </span>
                )}
              </div>
            </div>

            <div
              className="tabular mt-2 text-xs"
              style={{ color: 'var(--sky-muted)' }}
              title={
                realmProgress.nextThreshold !== null
                  ? `التشي التراكمي: ${formatNumber(accountState.cumulative_qi)} من أصل ${formatNumber(realmProgress.nextThreshold)} Qi`
                  : undefined
              }
            >
              الإجمالي:{' '}
              <bdi dir="ltr" className="font-semibold" style={{ color: 'var(--sky-ink)' }}>
                {formatNumber(accountState.cumulative_qi)} Qi
              </bdi>
            </div>

            {fledglingSpectrum ? (
              <div
                className="mt-2 flex items-center gap-1"
                title={`طيف النشأة (${fledglingSpectrum.activeColor.name_ar})`}
              >
                {FLEDGLING_SPECTRUM.map((c, idx) => (
                  <span
                    key={c.id}
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: c.hex,
                      opacity: idx < fledglingSpectrum.litCount ? 1 : 0.28,
                    }}
                  />
                ))}
              </div>
            ) : null}
          </div>

          {/* Realm Title, Lore & Breakthrough CTA */}
          <div className="min-w-0 text-center md:text-start">
            <div className="text-xs font-medium" style={{ color: 'var(--sky-gold)' }}>
              {currentRealm.tier}
            </div>
            <h1 className="m-0 mt-1 text-2xl font-bold sm:text-3xl" style={{ color: 'var(--sky-ink)' }}>
              {currentRealm.name_ar}
            </h1>
            <div className="mt-0.5 text-xs" style={{ color: 'var(--sky-muted)' }}>
              <bdi dir="ltr">{currentRealm.name_en}</bdi>
            </div>
            <p
              className="m-0 mt-2 max-w-xl text-sm leading-relaxed"
              style={{ color: 'var(--sky-muted)' }}
            >
              {currentRealm.lore_summary}
            </p>

            {/* Qi Deficit Indicator (strictly clamped 0% ring floor) */}
            {realmProgress.qiDeficit > 0 ? (
              <div
                className="mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs"
                style={{
                  background: 'var(--crimson-wash)',
                  borderColor: 'var(--crimson-border)',
                  color: 'var(--sky-ink)',
                }}
              >
                <IconAlert size={14} />
                <span>
                  عجز تشي بعد التسوية:{' '}
                  <span className="tabular inline-flex items-center gap-1 font-semibold">
                    <bdi dir="ltr">-{formatNumber(realmProgress.qiDeficit)}</bdi>
                    <span>Qi</span>
                  </span>
                </span>
              </div>
            ) : null}

            {/* 4-State Breakthrough CTA */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 md:justify-start">
              {isApexRank ? (
                <div
                  className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold"
                  style={{
                    background: 'var(--sky-surface)',
                    borderColor: 'var(--sky-gold)',
                    color: 'var(--sky-gold)',
                  }}
                >
                  <IconSparkles size={16} />
                  <span>بلغت القمة العليا — لا حدود بعد هذه المرتبة</span>
                </div>
              ) : effectiveCanBreakthrough ? (
                daoHeartBlocked ? (
                  <div
                    className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs"
                    style={{
                      background: 'var(--sky-surface)',
                      borderColor: 'var(--sky-gold)',
                      color: 'var(--sky-ink)',
                    }}
                  >
                    <IconAlert size={15} />
                    <span>
                      التشي مكتمل، لكن الاختراق يتطلب قلب داو{' '}
                      <bdi dir="ltr" className="tabular font-semibold">
                        {requiredDhForBreakthrough}+
                      </bdi>{' '}
                      (الحالي <bdi dir="ltr">{effectiveDhScore}</bdi>)
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => setOverlay('breakthrough')}
                    className="tap-target inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors disabled:opacity-50"
                    style={{
                      background: 'var(--crimson)',
                      color: '#FFFFFF',
                    }}
                  >
                    <IconSparkles size={17} />
                    <span>
                      اختراق المرتبة إلى {nextRealm?.name_ar}
                      {effectiveReadyCount > 1
                        ? ` (+${effectiveReadyCount} مراتب)`
                        : ''}
                    </span>
                  </button>
                )
              ) : nextRealm ? (
                <div className="text-xs" style={{ color: 'var(--sky-muted)' }}>
                  التالي: <strong style={{ color: 'var(--sky-ink)' }}>{nextRealm.name_ar}</strong> — متبقي{' '}
                  <bdi dir="ltr" className="tabular font-semibold" style={{ color: 'var(--sky-accent)' }}>
                    {formatNumber(realmProgress.qiRemainingToNext)} Qi
                  </bdi>
                </div>
              ) : null}
            </div>
          </div>

          {/* Dynamic Stamina Ladder (Qi & Stones from live settings) + Open-Ended Taper Pill */}
          <div
            className="mx-auto w-full max-w-sm rounded-2xl border p-4 md:mx-0 md:w-80"
            style={{
              background: 'var(--sky-surface)',
              borderColor: 'var(--sky-border)',
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold" style={{ color: 'var(--sky-muted)' }}>
                  منحنى الخلوة
                </span>
                <div
                  role="group"
                  aria-label="نوع مضاعف المنحنى"
                  className="inline-flex rounded-lg border p-0.5 text-[10px]"
                  style={{ background: 'var(--sky-bg)', borderColor: 'var(--sky-border)' }}
                >
                  {([
                    { id: 'qi', label: 'تشي' },
                    { id: 'stones', label: 'أحجار' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={curveMode === opt.id}
                      onClick={() => setCurveMode(opt.id)}
                      className="rounded-md px-2 py-0.5 font-semibold"
                      style={{
                        background:
                          curveMode === opt.id
                            ? opt.id === 'qi'
                              ? 'var(--sky-accent)'
                              : 'var(--sky-gold)'
                            : 'transparent',
                        color: curveMode === opt.id ? 'var(--sky-bg)' : 'var(--sky-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {taperBracket ? (
                <span
                  className="tabular inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
                  style={{ background: 'var(--sky-bg)', color: 'var(--sky-gold)' }}
                  title={`مضاعف التركيز بعد تجاوز ${formatBracketMark(taperBracket.start_min)}`}
                >
                  <span>بعد {formatBracketMark(taperBracket.start_min)}</span>
                  <bdi dir="ltr">×{formatMult(taperBracket.mult)}</bdi>
                </span>
              ) : null}
            </div>
            <div className="flex min-h-[88px] items-end justify-between gap-1 pt-2">
              {ladderBars.map((bar) => {
                const heightPx = Math.max(10, Math.round((bar.mult / maxMult) * 42));
                const barColor = curveMode === 'qi' ? 'var(--sky-accent)' : 'var(--sky-gold)';
                return (
                  <div
                    key={bar.key}
                    className="group flex min-w-0 flex-1 flex-col items-center gap-1"
                    title={`الشريحة ${bar.rangeLabel}: مضاعف ×${formatMult(bar.mult)}`}
                  >
                    <span
                      className="tabular text-[9px] leading-none"
                      style={{ color: 'var(--sky-muted)' }}
                    >
                      <bdi dir="ltr">×{formatMult(bar.mult)}</bdi>
                    </span>
                    <div
                      className="w-full rounded-t-md transition-opacity group-hover:opacity-100"
                      style={{
                        height: `${heightPx}px`,
                        background: barColor,
                        opacity: 0.5 + (bar.mult / maxMult) * 0.5,
                      }}
                    />
                    <span
                      className="text-[9px] leading-none font-medium"
                      style={{ color: 'var(--sky-ink)' }}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* SVG Mountain Horizon Bridge transitioning Sky -> Canvas */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 84"
        preserveAspectRatio="none"
        className="block h-11 w-full sm:h-14"
      >
        <path
          d="M0 54 L180 22 L370 50 L610 14 L870 46 L1120 18 L1310 48 L1440 28 L1440 84 L0 84 Z"
          fill="var(--mtn-1)"
        />
        <path
          d="M0 64 L250 38 L520 62 L790 30 L1080 58 L1300 36 L1440 54 L1440 84 L0 84 Z"
          fill="var(--mtn-2)"
        />
        <path
          d="M0 74 Q360 56 720 72 T1440 68 L1440 84 L0 84 Z"
          fill="var(--canvas)"
        />
      </svg>
    </header>
  );
}
