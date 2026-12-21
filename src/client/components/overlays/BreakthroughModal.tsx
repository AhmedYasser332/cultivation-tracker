'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconSparkles } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';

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
  const [celebratedName, setCelebratedName] = useState<string | null>(null);

  if (overlay !== 'breakthrough' || !data) return null;

  const { realmProgress, accountState } = data;
  const nextRealm = realmProgress.nextRealm;

  async function executeBreakthrough(claimAll: boolean) {
    if (claiming) return;
    setClaiming(true);
    try {
      const res = await apiFetchJson<{
        newRank?: number;
        newRealmNameAr?: string;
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
      setCelebratedName(reachedName);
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
        setCelebratedName(null);
        setOverlay(null);
      }}
      title={celebratedName ? 'اكتمل الاختراق' : 'طقس اختراق المرتبة'}
      subtitle={
        celebratedName
          ? 'استقرت طاقة التشي في المرتبة الجديدة بثبات'
          : 'تأكيد الصعود إلى المرتبة التالية في أطلس الصقل'
      }
      footer={
        celebratedName ? (
          <button
            type="button"
            onClick={() => {
              setCelebratedName(null);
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
            {realmProgress.readyBreakthroughCount > 1 ? (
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
                اختراق الكل (+{realmProgress.readyBreakthroughCount} مراتب)
              </button>
            ) : null}
            <button
              type="button"
              disabled={claiming || !realmProgress.canBreakthrough}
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
      {celebratedName ? (
        <div
          className="rounded-2xl border p-6 text-center"
          style={{
            background: 'var(--jade-wash)',
            borderColor: 'var(--jade-border)',
          }}
        >
          <IconSparkles size={32} className="mx-auto" style={{ color: 'var(--jade)' }} />
          <div className="font-display mt-3 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
            {celebratedName}
          </div>
          <p className="m-0 mt-2 text-sm" style={{ color: 'var(--ink-soft)' }}>
            {realmProgress.currentRealm.breakthrough_sign}
          </p>
        </div>
      ) : nextRealm ? (
        <div className="space-y-4 text-sm">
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
