'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import {
  DEFAULT_INNER_WORLD_LANDMARKS,
  FLEDGLING_SPECTRUM,
  IMMORTAL_POTENTIALS,
} from '@/domain/inner-world';
import { formatNumber } from '@/domain/i18n/ar';
import { breakthroughReadiness } from '@/client/store/breakthrough-readiness';

const InnerWorld3DStage = dynamic(
  () =>
    import('@/client/components/inner-world/InnerWorld3DStage').then((m) => m.InnerWorld3DStage),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-[220px] items-center justify-center rounded-2xl border text-xs sm:h-[260px]"
        style={{
          background: 'var(--sky-bg)',
          borderColor: 'var(--sky-border)',
          color: 'var(--sky-muted)',
        }}
      >
        جارٍ إشعال طقس تحوّل المرتبة...
      </div>
    ),
  }
);

export function BreakthroughModal() {
  const { data } = useCultivationData();
  const { overlay } = useCultivationUi();
  if (overlay !== 'breakthrough' || !data) return null;
  return <BreakthroughModalContent />;
}

function BreakthroughModalContent() {
  const { data, isOffline, refreshBootstrap, pushToast, emitStageEvent, playFeedbackSound } = useCultivationData();
  const { motionMode, activeTab, setActiveBreakthroughCelebration, setOverlay, setActiveTab } = useCultivationUi();

  const [claiming, setClaiming] = useState(false);
  const [horizonLockedMsg, setHorizonLockedMsg] = useState<string | null>(null);
  const [cinematicReveal, setCinematicReveal] = useState(false);
  const [celebrated, setCelebrated] = useState<{
    name: string;
    fromRank: number;
    toRank: number;
    breakthroughKey: number;
    essenceGained: number;
    contributionGained: number;
    bottleneckPillUsed: boolean;
    bottleneckBonusQi?: number;
    foundationNote?: string;
  } | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      setActiveBreakthroughCelebration(null);
    };
  }, [setActiveBreakthroughCelebration]);

  const isReducedMotion =
    motionMode === 'reduced' ||
    (motionMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const promoted = activeTab === 'world' && Boolean(data?.innerWorld);
  const playingFullscreenCinematic = Boolean(celebrated && promoted && !cinematicReveal && !isReducedMotion);

  useEffect(() => {
    if (!playingFullscreenCinematic || !celebrated) return;
    const isPivotal = [13, 23, 33, 39].includes(celebrated.toRank);
    const delayMs = isPivotal ? 3500 : 3200;
    const timer = window.setTimeout(() => setCinematicReveal(true), delayMs);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        setCinematicReveal(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [playingFullscreenCinematic, celebrated]);

  if (!data) return null;

  const { realmProgress, accountState, activeEffects, innerWorld } = data;
  const nextRealm = realmProgress.nextRealm;
  const { progress: effectiveProgress, bonus: bottleneckBonus, heartReduction, blocked } = breakthroughReadiness(data);
  const pillActive = bottleneckBonus > 0 || heartReduction > 0 || Boolean(activeEffects?.bottleneck_pill_active);
  const cannotConfirm = claiming || isOffline || !effectiveProgress.canBreakthrough || Boolean(blocked);

  const eligibleFledglingDef = innerWorld
    ? FLEDGLING_SPECTRUM.find((s) => s.level === innerWorld.eligibility.eligibleFledglingColor)
    : null;
  const eligibleImmortalDef = innerWorld
    ? IMMORTAL_POTENTIALS.find((p) => p.tier === innerWorld.eligibility.eligibleImmortalPotential)
    : null;

  async function executeBreakthrough(claimAll: boolean) {
    if (claiming) return;
    setClaiming(true);
    setHorizonLockedMsg(null);
    try {
      const res = await apiFetchJson<{
        fromRank?: number;
        toRank?: number;
        essenceGained?: number;
        contributionGained?: number;
        bottleneckPillUsed?: boolean;
        bonusQi?: number;
        bottleneckBonusQi?: number;
        fledglingColorLevel?: number | null;
        immortalPotentialTier?: number | null;
        blockedReason?: string | null;
      }>('/api/breakthrough', {
        method: 'POST',
        idempotencyIntent: `breakthrough:${accountState.current_realm_rank}:${claimAll}`,
        body: {
          expectedRank: accountState.current_realm_rank,
          claimAll,
        },
      });
      if (!promoted && res.fromRank != null && res.toRank != null && res.toRank > res.fromRank) {
        emitStageEvent('breakthrough', {
          titleAr: 'اكتمل اختراق المرتبة', fromRank: res.fromRank, toRank: res.toRank,
          deltas: { essence: res.essenceGained, contribution: res.contributionGained },
        });
      }
      playFeedbackSound();
      const snap = await refreshBootstrap(true);
      const reachedName =
        snap?.realmProgress.currentRealm.name_ar ??
        nextRealm?.name_ar ??
        'المرتبة الجديدة';

      let foundationNote: string | undefined;
      if (res.blockedReason) {
        foundationNote = 'توقف الصعود المتعدد عند سقف الأساس الحالي — يمكنك إعادة صقل الأساس من تبويب العالم.';
      } else if ((res.fromRank ?? 0) < 33 && (res.toRank ?? 0) >= 33 && res.immortalPotentialTier) {
        const pot = IMMORTAL_POTENTIALS.find((p) => p.tier === res.immortalPotentialTier);
        if (pot) foundationNote = `تم تثبيت إمكانية الخالد: ${pot.labelAr} (${pot.tier}/9) — السقف: ${pot.ceilingLabelAr}`;
      } else if ((res.fromRank ?? 0) < 23 && (res.toRank ?? 0) >= 23 && res.fledglingColorLevel) {
        const spec = FLEDGLING_SPECTRUM.find((s) => s.level === res.fledglingColorLevel);
        if (spec) foundationNote = `تم تثبيت طيف الناشئ: ${spec.nameAr} (${spec.level}/8) — السقف: ${spec.ceilingLabelAr}`;
      }

      const prevRank = res.fromRank ?? accountState.current_realm_rank;
      const reachedRank = res.toRank ?? snap?.accountState.current_realm_rank ?? prevRank + 1;

      if (isMountedRef.current) {
        const key = Date.now();
        setCinematicReveal(!promoted || isReducedMotion);
        if (promoted) setActiveBreakthroughCelebration({ fromRank: prevRank, toRank: reachedRank, key });
        setCelebrated({
          name: reachedName,
          fromRank: prevRank,
          toRank: reachedRank,
          breakthroughKey: key,
          essenceGained: Number(res.essenceGained ?? 50),
          contributionGained: Number(res.contributionGained ?? 40),
          bottleneckPillUsed: Boolean(res.bottleneckPillUsed),
          bottleneckBonusQi: res.bonusQi ?? res.bottleneckBonusQi ?? bottleneckBonus,
          foundationNote,
        });
      }
      if (!promoted) {
        pushToast(`تم اختراق المرتبة بنجاح إلى ${reachedName}`, 'success');
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'HORIZON_LOCKED') {
          if (isMountedRef.current) {
            setHorizonLockedMsg(
              'الطريق إلى هذه المرتبة مغلق بسقف أساسك الحالي. انتقل إلى تبويب «العالم» لتنفيذ «إعادة صقل الأساس» وفتح الآفاق التالية.'
            );
          }
          pushToast('المرتبة مغلقة بسقف الأساس — أعد صقل الأساس من قسم العالم الداخلي', 'warning');
        } else if (err.payload.error === 'DAO_HEART_TOO_LOW') {
          pushToast('قلب الداو أقل من الحد الأدنى المطلوب للاختراق', 'warning');
        } else if (err.payload.error === 'RANK_CONFLICT') {
          pushToast('تم تحديث المرتبة بالفعل في نافذة أخرى', 'info');
          await refreshBootstrap(true);
          if (isMountedRef.current) {
            setOverlay(null);
          }
        } else {
          pushToast(err.message, 'danger');
        }
      } else {
        pushToast('تعذر الاتصال بالخادم لإتمام الاختراق — تحقق من الاتصال وحاول مجدداً', 'danger');
      }
    } finally {
      if (isMountedRef.current) {
        setClaiming(false);
      }
    }
  }

  if (playingFullscreenCinematic) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="مشهد الاختراق السينمائي"
        className="pointer-events-none fixed inset-0 z-[60]"
        dir="rtl"
      >
        <button
          type="button"
          onClick={() => setCinematicReveal(true)}
          aria-label="تخطي المشهد السينمائي"
          className="pointer-events-auto tap-target fixed end-4 top-[calc(1rem+env(safe-area-inset-top))] rounded-full border border-sky-200/25 bg-[#06122a]/70 px-4 py-2 text-xs font-semibold text-sky-100/90 backdrop-blur-md transition hover:bg-[#0c1d3d]/85"
        >
          تخطي
        </button>
      </div>
    );
  }

  return (
    <AppDialog
      open
      cinematic={Boolean(celebrated && promoted)}
      onClose={() => {
        setCelebrated(null);
        setCinematicReveal(false);
        setHorizonLockedMsg(null);
        setOverlay(null);
      }}
      title={celebrated ? 'اكتمل الاختراق' : 'طقس اختراق المرتبة'}
      subtitle={
        celebrated
          ? 'استقرت طاقة التشي في المرتبة الجديدة بثبات'
          : 'تأكيد الصعود إلى المرتبة التالية في أطلس الصقل'
      }
      footer={
        celebrated ? (
          <button
            type="button"
            onClick={() => {
              setCelebrated(null);
              setOverlay(null);
            }}
            className="tap-target rounded-xl px-5 py-2 text-sm font-semibold"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            متابعة الرحلة
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setHorizonLockedMsg(null);
                setOverlay(null);
              }}
              className="tap-target rounded-xl border px-4 py-2 text-sm"
              style={{
                borderColor: 'var(--hairline-strong)',
                background: 'var(--surface-lift)',
                color: 'var(--ink)',
              }}
            >
              لاحقاً
            </button>
            {effectiveProgress.readyBreakthroughCount > 1 ? (
              <button
                type="button"
                disabled={cannotConfirm}
                onClick={() => executeBreakthrough(true)}
                className="tap-target rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{
                  borderColor: 'var(--jade-border)',
                  background: 'var(--jade-wash)',
                  color: 'var(--jade)',
                }}
              >
                اختراق الكل (<bdi dir="ltr">+{effectiveProgress.readyBreakthroughCount}</bdi> مراتب)
              </button>
            ) : null}
            <button
              type="button"
              disabled={cannotConfirm}
              onClick={() => executeBreakthrough(false)}
              className="tap-target rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-50"
              style={{ background: 'var(--crimson)', color: '#FFFFFF' }}
            >
              {claiming ? 'جارٍ الاختراق...' : 'تأكيد الاختراق الآن'}
            </button>
          </>
        )
      }
    >
      {celebrated ? (
        <div className="space-y-4 text-center">
          {/* Live 3D Cultivator Breakthrough Transformation Sequence */}
          {!promoted && <InnerWorld3DStage
            mode="breakthrough"
            fromRank={celebrated.fromRank}
            rank={celebrated.toRank}
            breakthroughKey={celebrated.breakthroughKey}
            realmNameAr={celebrated.name}
            realmTier={realmProgress.currentRealm.tier}
            daoHeartScore={data.effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score}
            tribulationActive={(data.effectiveDaoHeart?.activeDebuff ?? 0) > 0}
            weatherLabelAr={innerWorld?.weather.labelAr ?? 'صفاء فلكي'}
            weatherTone={innerWorld?.weather.tone ?? 'jade'}
            fledglingColorLevel={innerWorld?.fledglingColorLevel ?? null}
            immortalPotentialTier={innerWorld?.immortalPotentialTier ?? null}
            landmarks={innerWorld?.landmarks ?? DEFAULT_INNER_WORLD_LANDMARKS}
            awakenedCellsRatioPct={innerWorld?.cells.ratioPct ?? 0}
            scope="total"
            motionMode={motionMode}
          />}

          <div
            className="relative overflow-hidden rounded-2xl border p-4 text-center"
            style={{
              background: 'var(--jade-wash)',
              borderColor: 'var(--jade-border)',
            }}
          >
            {activeEffects?.equipped_dao_title ? (
              <div className="text-xs font-bold" style={{ color: 'var(--gold)' }}>
                {activeEffects.equipped_dao_title}
              </div>
            ) : null}
            <div className="font-display mt-1 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
              {celebrated.name}
            </div>
            <p className="m-0 mt-1.5 text-sm" style={{ color: 'var(--ink-soft)' }}>
              {realmProgress.currentRealm.breakthrough_sign}
            </p>
            <div className="tabular mt-3 flex flex-wrap justify-center gap-2 text-xs font-bold">
              <span className="rounded-full px-3 py-1" style={{ background: 'var(--surface-lift)', color: 'var(--jade)' }}>
                <bdi dir="ltr">+{celebrated.essenceGained}</bdi> جوهر عالم
              </span>
              <span className="rounded-full px-3 py-1" style={{ background: 'var(--surface-lift)', color: 'var(--gold)' }}>
                <bdi dir="ltr">+{celebrated.contributionGained}</bdi> مساهمة طائفة
              </span>
              {celebrated.bottleneckPillUsed ? (
                <span className="rounded-full px-3 py-1" style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}>
                  <bdi dir="ltr">+{formatNumber(celebrated.bottleneckBonusQi ?? bottleneckBonus)} Qi</bdi> (حبة كسر العنق)
                </span>
              ) : null}
            </div>
            {celebrated.foundationNote ? (
              <div
                className="mt-3 rounded-xl border px-3 py-2 text-xs font-semibold"
                style={{ background: 'var(--surface-lift)', borderColor: 'var(--gold-border)', color: 'var(--ink)' }}
              >
                {celebrated.foundationNote}
              </div>
            ) : null}
          </div>
        </div>
      ) : nextRealm ? (
        <div className="space-y-4 text-sm">
          {blocked && !horizonLockedMsg && <p className="text-(--crimson-text)">{blocked}</p>}
          {horizonLockedMsg ? (
            <div
              role="alert"
              className="space-y-2 rounded-xl border p-3.5 text-xs"
              style={{
                background: 'var(--crimson-wash)',
                borderColor: 'var(--crimson-border)',
                color: 'var(--ink)',
              }}
            >
              <div className="flex items-start gap-2 font-semibold">
                <IconAlert size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
                <span>{horizonLockedMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHorizonLockedMsg(null);
                  setOverlay(null);
                  setActiveTab('world');
                }}
                className="tap-target rounded-lg px-3 py-1.5 text-xs font-bold"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                الانتقال إلى العالم الداخلي لصقل الأساس
              </button>
            </div>
          ) : null}
          {nextRealm.rank === 23 && eligibleFledglingDef ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs"
              style={{ background: 'var(--surface)', borderColor: eligibleFledglingDef.hex }}
            >
              <div className="font-bold" style={{ color: 'var(--ink)' }}>
                بوابة الناشئ الطيفية: ستُثبّت اللون «{eligibleFledglingDef.nameAr}» (<bdi dir="ltr">{eligibleFledglingDef.level}/8</bdi>)
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                السقف المتاح بهذا الأساس: {eligibleFledglingDef.ceilingLabelAr} (يمكنك لاحقاً إعادة صقل الأساس من تبويب العالم).
              </div>
            </div>
          ) : null}
          {nextRealm.rank === 33 && eligibleImmortalDef ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs"
              style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)' }}
            >
              <div className="font-bold" style={{ color: 'var(--ink)' }}>
                بوابة الخالد (9 درجات): ستُثبّت «{eligibleImmortalDef.labelAr}» (<bdi dir="ltr">{eligibleImmortalDef.tier}/9</bdi>)
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                السقف المتاح: {eligibleImmortalDef.ceilingLabelAr}.
              </div>
            </div>
          ) : null}
          {pillActive ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
              style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)', color: 'var(--gold)' }}
            >
              حبة كسر العنق الزجاجي مفعّلة: تُخفض شرط قلب الداو بـ <bdi dir="ltr">{heartReduction}</bdi> نقاط وتمنح{' '}
              <bdi dir="ltr">+{formatNumber(bottleneckBonus)} Qi</bdi> إضافي عند التأكيد!
            </div>
          ) : null}
          <div
            className="rounded-2xl border p-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
          >
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              المرتبة التالية (رقم <bdi dir="ltr">#{nextRealm.rank}</bdi>)
            </div>
            <div className="font-display mt-1 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
              {nextRealm.name_ar}
            </div>
            <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
              <bdi dir="ltr">{nextRealm.name_en}</bdi> • {nextRealm.tier}
            </div>
            <p className="m-0 mt-2 text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              {nextRealm.lore_summary}
            </p>
          </div>

          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
            <span>التشي التراكمي الحالي</span>
            <strong className="tabular" style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">{formatNumber(accountState.cumulative_qi)} Qi</bdi>
            </strong>
          </div>
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
            <span>حد المرتبة التالية</span>
            <strong className="tabular">
              <bdi dir="ltr">{formatNumber(realmProgress.nextThreshold ?? 0)} Qi</bdi>
            </strong>
          </div>
        </div>
      ) : null}
    </AppDialog>
  );
}
