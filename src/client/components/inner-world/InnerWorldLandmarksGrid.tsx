'use client';

import { useCultivationData } from '@/client/store/cultivation-provider';
import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconLock, IconSparkles } from '@/client/components/icons';
import { INNER_WORLD_LANDMARKS } from '@/domain/inner-world';
import { discountedCost } from '@/domain/shop/quote';
import { formatNumber } from '@/domain/i18n/ar';
import type { InnerWorldLandmarkId, InnerWorldLandmarksMap } from '@/domain/types';

interface Props {
  landmarks: InnerWorldLandmarksMap;
  rank: number;
  worldEssence: number;
  landmarkDiscountBp?: number;
  isOffline: boolean;
  onBeforeAction: () => void;
  onUpgraded: (nameAr: string, essenceCost?: number) => Promise<void>;
  pushToast: (text: string, tone?: 'success' | 'warning' | 'danger' | 'info') => void;
}

const PATH_LABEL_AR: Record<'qi' | 'body' | 'soul', string> = {
  qi: 'مسار التشي',
  body: 'مسار الجسد',
  soul: 'مسار الروح',
};

export function InnerWorldLandmarksGrid({
  landmarks,
  rank,
  worldEssence,
  landmarkDiscountBp = 0,
  isOffline,
  onBeforeAction,
  onUpgraded,
  pushToast,
}: Props) {
  const { refreshBootstrap } = useCultivationData();
  const [busyId, setBusyId] = useState<InnerWorldLandmarkId | null>(null);

  async function handleUpgrade(landmarkId: InnerWorldLandmarkId, expectedLevel: number, expectedCost: number, nameAr: string) {
    if (busyId || isOffline) return;
    onBeforeAction();
    setBusyId(landmarkId);
    try {
      const res = await apiFetchJson<{ essenceCost?: number }>('/api/inner-world/upgrade', {
        method: 'POST',
        idempotencyIntent: `iw-upgrade:${landmarkId}:lv${expectedLevel}:${expectedCost}`,
        body: { landmarkId, expectedLevel, expectedCost },
      });
      await onUpgraded(nameAr, res.essenceCost);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'LANDMARK_QUOTE_CHANGED' || err.payload.ambiguous) {
          pushToast(err.payload.ambiguous ? err.message : 'تغيّر مستوى المعلم أو تكلفته. راجع العرض المحدّث قبل الترقية.', 'warning');
          await refreshBootstrap(true);
        } else if (err.payload.error === 'INSUFFICIENT_ESSENCE') {
          pushToast('جوهر العالم غير كافٍ لهذه الترقية', 'warning');
        } else if (err.payload.error === 'RANK_LOCKED') {
          pushToast('لم تبلغ المرتبة المطلوبة لفتح هذا المعلم بعد', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      } else {
        pushToast('تعذرت ترقية المعلم', 'danger');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="معالم العالم الداخلي القابلة للترقية"
      className="space-y-4 rounded-2xl border p-4 sm:p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <div>
          <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            معالم العالم الداخلي (توسعة الاستضافة والمكافآت)
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            تُرقّى حصرياً بجوهر العالم — كل ترقية ترفع سعة استضافة الأحياء وتضاعف فيض المكافآت وتظهر مباشرة على المجسّم
          </p>
        </div>
        <div
          className="tabular inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
          style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
        >
          <IconSparkles size={13} />
          <span>
            جوهر العالم المتاح: <bdi dir="ltr">{formatNumber(worldEssence)}</bdi>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {INNER_WORLD_LANDMARKS.map((lm) => {
          const curLv = landmarks[lm.id] ?? 0;
          const isLocked = rank < lm.unlockRank;
          const isMaxed = curLv >= lm.maxLevel;
          const baseNextCost = isMaxed ? 0 : (lm.costs[curLv] ?? 0);
          const nextCost =
            baseNextCost > 0 && landmarkDiscountBp > 0
              ? discountedCost(baseNextCost, landmarkDiscountBp)
              : baseNextCost;
          const canAfford = worldEssence >= nextCost;
          const isBusy = busyId === lm.id;

          return (
            <article
              key={lm.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
              style={{
                background: 'var(--surface)',
                borderColor: curLv > 0 ? 'var(--jade-border)' : 'var(--hairline)',
                opacity: isLocked ? 0.72 : 1,
              }}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold" style={{ color: 'var(--gold)' }}>
                      {PATH_LABEL_AR[lm.path]}
                    </div>
                    <h4 className="m-0 mt-0.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                      {lm.nameAr}
                    </h4>
                  </div>
                  <span
                    className="tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                    style={{
                      background: isMaxed ? 'var(--gold-wash)' : 'var(--jade-wash)',
                      color: isMaxed ? 'var(--gold)' : 'var(--jade)',
                    }}
                  >
                    <bdi dir="ltr">
                      Lv {curLv}/{lm.maxLevel}
                    </bdi>
                  </span>
                </div>

                {/* 5-level pip bar */}
                <div className="grid grid-cols-5 gap-1">
                  {Array.from({ length: lm.maxLevel }, (_, idx) => (
                    <div
                      key={idx}
                      className="h-1.5 rounded-full"
                      style={{
                        background: idx < curLv ? 'var(--jade)' : 'var(--hairline-strong)',
                      }}
                    />
                  ))}
                </div>

                <div
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                  style={{ background: 'var(--surface-lift)', color: 'var(--jade)' }}
                >
                  {lm.bonusPerLevelAr}
                </div>

                <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                  {lm.effectDescAr}
                </p>
              </div>

              <div>
                {isLocked ? (
                  <div
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"
                    style={{
                      background: 'var(--surface-lift)',
                      borderColor: 'var(--hairline)',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    <IconLock size={14} />
                    <span>يُفتح عند الرتبة <bdi dir="ltr">{lm.unlockRank}</bdi></span>
                  </div>
                ) : isMaxed ? (
                  <div
                    className="flex min-h-[44px] items-center justify-center rounded-xl border px-3 text-xs font-bold"
                    style={{
                      background: 'var(--gold-wash)',
                      borderColor: 'var(--gold-border)',
                      color: 'var(--gold)',
                    }}
                  >
                    بلغ الحد الأقصى (المستوى <bdi dir="ltr">5</bdi>)
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyId !== null || isOffline || !canAfford}
                    onClick={() => handleUpgrade(lm.id, curLv, nextCost, lm.nameAr)}
                    className="tap-target flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50"
                    style={{
                      background: canAfford ? 'var(--jade)' : 'var(--surface-lift)',
                      color: canAfford ? 'var(--jade-contrast)' : 'var(--ink-muted)',
                      border: canAfford ? 'none' : '1px solid var(--hairline-strong)',
                    }}
                  >
                    <IconSparkles size={14} />
                    <span>
                      {isBusy ? 'جارٍ الترقية...' : <>
                        ترقية للمستوى <bdi dir="ltr">{curLv + 1}</bdi> (<bdi dir="ltr">{formatNumber(nextCost)}</bdi> جوهر
                        {nextCost < baseNextCost && <> بعد خصم <bdi dir="ltr">{landmarkDiscountBp / 100}%</bdi></>})
                      </>}
                    </span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
