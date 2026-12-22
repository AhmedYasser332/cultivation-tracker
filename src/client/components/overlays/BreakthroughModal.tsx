'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconSparkles } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import { computeRealmProgress } from '@/domain/realms';

export function BreakthroughModal() {
  const {
    data,
    overlay,
    setOverlay,
    refreshBootstrap,
    pushToast,
    playFeedbackSound,
  } = useCultivation();

  const [claiming, setClaiming] = useState(false);
  const [celebrated, setCelebrated] = useState<{
    name: string;
    essenceGained: number;
    contributionGained: number;
    bottleneckPillUsed: boolean;
  } | null>(null);

  if (overlay !== 'breakthrough' || !data) return null;

  const { realmProgress, accountState, activeEffects, realms, settings } = data;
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

  async function executeBreakthrough(claimAll: boolean) {
    if (claiming) return;
    setClaiming(true);
    try {
      const res = await apiFetchJson<{
        newRank?: number;
        newRealmNameAr?: string;
        essenceGained?: number;
        contributionGained?: number;
        bottleneckPillUsed?: boolean;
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
        res.newRealmNameAr ??
        snap?.realmProgress.currentRealm.name_ar ??
        nextRealm?.name_ar ??
        'المرتبة الجديدة';
      setCelebrated({
        name: reachedName,
        essenceGained: Number(res.essenceGained ?? 50),
        contributionGained: Number(res.contributionGained ?? 40),
        bottleneckPillUsed: Boolean(res.bottleneckPillUsed),
      });
      pushToast(`تم اختراق المرتبة بنجاح إلى ${reachedName}`, 'success');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'DAO_HEART_TOO_LOW') {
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
        </div>
      ) : nextRealm ? (
        <div className="space-y-4 text-sm">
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
