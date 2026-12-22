'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconSparkles } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivation } from '@/client/store/cultivation-provider';
import { FLEDGLING_SPECTRUM, IMMORTAL_POTENTIALS } from '@/domain/inner-world';
import { formatNumber } from '@/domain/i18n/ar';
import { computeRealmProgress } from '@/domain/realms';

export function BreakthroughModal() {
  const {
    data,
    overlay,
    setOverlay,
    setActiveTab,
    refreshBootstrap,
    pushToast,
    playFeedbackSound,
  } = useCultivation();

  const [claiming, setClaiming] = useState(false);
  const [horizonLockedMsg, setHorizonLockedMsg] = useState<string | null>(null);
  const [celebrated, setCelebrated] = useState<{
    name: string;
    essenceGained: number;
    contributionGained: number;
    bottleneckPillUsed: boolean;
    foundationNote?: string;
  } | null>(null);

  if (overlay !== 'breakthrough' || !data) return null;

  const { realmProgress, accountState, activeEffects, realms, settings, innerWorld } = data;
  const nextRealm = realmProgress.nextRealm;
  const pillActive = Boolean(activeEffects?.bottleneck_pill_active);
  const effectiveProgress = pillActive
    ? computeRealmProgress(
        Number(accountState.cumulative_qi) + 200,
        accountState.current_realm_rank,
        realms,
        settings.progression.realm_pacing_scale
      )
    : realmProgress;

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
        fledglingColorLevel?: number | null;
        immortalPotentialTier?: number | null;
        blockedReason?: string | null;
      }>('/api/breakthrough', {
        method: 'POST',
        body: {
          expectedRank: accountState.current_realm_rank,
          claimAll,
        },
      });
      playFeedbackSound();
      const snap = await refreshBootstrap(true);
      const reachedName =
        snap?.realmProgress.currentRealm.name_ar ??
        nextRealm?.name_ar ??
        'المرتبة الجديدة';

      let foundationNote: string | undefined;
      if (res.blockedReason) {
        foundationNote = 'توقف الصعود المتعدد عند سقف الأساس الحالي — يمكنك إعادة صقل الأساس من تبويب «العالم».';
      } else if ((res.fromRank ?? 0) < 33 && (res.toRank ?? 0) >= 33 && res.immortalPotentialTier) {
        const pot = IMMORTAL_POTENTIALS.find((p) => p.tier === res.immortalPotentialTier);
        if (pot) foundationNote = `تم تثبيت إمكانية الخالد: ${pot.labelAr} (${pot.tier}/9) — السقف: ${pot.ceilingLabelAr}`;
      } else if ((res.fromRank ?? 0) < 23 && (res.toRank ?? 0) >= 23 && res.fledglingColorLevel) {
        const spec = FLEDGLING_SPECTRUM.find((s) => s.level === res.fledglingColorLevel);
        if (spec) foundationNote = `تم تثبيت طيف الناشئ: ${spec.nameAr} (${spec.level}/8) — السقف: ${spec.ceilingLabelAr}`;
      }

      setCelebrated({
        name: reachedName,
        essenceGained: Number(res.essenceGained ?? 50),
        contributionGained: Number(res.contributionGained ?? 40),
        bottleneckPillUsed: Boolean(res.bottleneckPillUsed),
        foundationNote,
      });
      pushToast(`تم اختراق المرتبة بنجاح إلى ${reachedName}`, 'success');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'HORIZON_LOCKED') {
          setHorizonLockedMsg(
            'الطريق إلى هذه المرتبة مغلق بسقف أساسك الحالي. انتقل إلى تبويب «العالم» لتنفيذ «إعادة صقل الأساس» وفتح الآفاق التالية.'
          );
          pushToast('المرتبة مغلقة بسقف الأساس — أعد صقل الأساس من تبويب العالم', 'warning');
        } else if (err.payload.error === 'DAO_HEART_TOO_LOW') {
          pushToast('قلب الداو أقل من الحد الأدنى المطلوب للاختراق', 'warning');
        } else if (err.payload.error === 'RANK_CONFLICT') {
          pushToast('تم تحديث المرتبة بالفعل في نافذة أخرى', 'info');
          await refreshBootstrap(true);
          setOverlay(null);
        } else {
          pushToast(err.message, 'danger');
        }
      }
    } finally {
      setClaiming(false);
    }
  }

  return (
    <AppDialog
      open
      onClose={() => {
        setCelebrated(null);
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
              onClick={() => setOverlay(null)}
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
                disabled={claiming}
                onClick={() => executeBreakthrough(true)}
                className="tap-target rounded-xl border px-4 py-2 text-sm font-semibold"
                style={{
                  borderColor: 'var(--jade-border)',
                  background: 'var(--jade-wash)',
                  color: 'var(--jade)',
                }}
              >
                اختراق الكل (+{effectiveProgress.readyBreakthroughCount} مراتب)
              </button>
            ) : null}
            <button
              type="button"
              disabled={claiming || !effectiveProgress.canBreakthrough}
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
        <div
          className="relative overflow-hidden rounded-2xl border p-6 text-center"
          style={{
            background: 'var(--jade-wash)',
            borderColor: 'var(--jade-border)',
          }}
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 motion-safe:animate-pulse" style={{ borderColor: 'var(--jade)', background: 'var(--surface-lift)' }}>
            <IconSparkles size={30} style={{ color: 'var(--jade)' }} />
          </div>
          {activeEffects?.equipped_dao_title ? (
            <div className="mt-2 text-xs font-bold" style={{ color: 'var(--gold)' }}>
              {activeEffects.equipped_dao_title}
            </div>
          ) : null}
          <div className="font-display mt-2 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
            {celebrated.name}
          </div>
          <p className="m-0 mt-2 text-sm" style={{ color: 'var(--ink-soft)' }}>
            {realmProgress.currentRealm.breakthrough_sign}
          </p>
          <div className="tabular mt-4 flex flex-wrap justify-center gap-2 text-xs font-bold">
            <span className="rounded-full px-3 py-1" style={{ background: 'var(--surface-lift)', color: 'var(--jade)' }}>
              +{celebrated.essenceGained} جوهر عالم
            </span>
            <span className="rounded-full px-3 py-1" style={{ background: 'var(--surface-lift)', color: 'var(--gold)' }}>
              +{celebrated.contributionGained} مساهمة طائفة
            </span>
            {celebrated.bottleneckPillUsed ? (
              <span className="rounded-full px-3 py-1" style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}>
                +200 Qi (حبة كسر العنق)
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
      ) : nextRealm ? (
        <div className="space-y-4 text-sm">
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
                  setActiveTab('inner-world');
                }}
                className="tap-target rounded-lg px-3 py-1.5 text-xs font-bold"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                الانتقال إلى تبويب العالم لصقل الأساس
              </button>
            </div>
          ) : null}
          {nextRealm.rank === 23 && eligibleFledglingDef ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs"
              style={{ background: 'var(--surface)', borderColor: eligibleFledglingDef.hex }}
            >
              <div className="font-bold" style={{ color: 'var(--ink)' }}>
                بوابة الناشئ الطيفية: ستُثبّت اللون «{eligibleFledglingDef.nameAr}» ({eligibleFledglingDef.level}/8)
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
                بوابة الخالد (9 درجات): ستُثبّت «{eligibleImmortalDef.labelAr}» ({eligibleImmortalDef.tier}/9)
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
              حبة كسر العنق الزجاجي مفعّلة: تُخفض شرط قلب الداو بـ 10 نقاط وتمنح +200 Qi إضافي عند التأكيد!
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
