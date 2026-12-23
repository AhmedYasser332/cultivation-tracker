'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconSparkles } from '@/client/components/icons';
import type { InnerWorldActionEvent } from '@/client/components/inner-world/InnerWorld3DStage';
import { InnerWorldBalancePanel } from '@/client/components/inner-world/InnerWorldBalancePanel';
import { InnerWorldCosmicLedger } from '@/client/components/inner-world/InnerWorldCosmicLedger';
import { InnerWorldLandmarksGrid } from '@/client/components/inner-world/InnerWorldLandmarksGrid';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import type { InnerWorldUnitMode } from '@/domain/types';

const InnerWorld3DStage = dynamic(
  () =>
    import('@/client/components/inner-world/InnerWorld3DStage').then((m) => m.InnerWorld3DStage),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex min-h-[380px] items-center justify-center rounded-2xl border text-xs"
        style={{
          background: 'var(--sky-bg)',
          borderColor: 'var(--sky-border)',
          color: 'var(--sky-muted)',
        }}
      >
        جارٍ إضاءة مشهد العالم الداخلي ثلاثي الأبعاد...
      </div>
    ),
  }
);

export function InnerWorldView() {
  const { data, overlay, motionMode, isOffline, refreshBootstrap, pushToast, playFeedbackSound } = useCultivation();

  const [scope, setScope] = useState<'total' | 'primary' | 'cells'>('total');
  const [unitOverride, setUnitOverride] = useState<InnerWorldUnitMode | null>(null);
  const [actionEvent, setActionEvent] = useState<InnerWorldActionEvent | null>(null);
  const [previewRank, setPreviewRank] = useState<number | null>(null);

  if (!data || !data.innerWorld) {
    return (
      <div
        className="rounded-2xl border p-8 text-center text-sm"
        style={{
          background: 'var(--surface-lift)',
          borderColor: 'var(--hairline)',
          color: 'var(--ink-muted)',
        }}
      >
        جارٍ تحميل بيانات العالم الداخلي...
      </div>
    );
  }

  const { accountState, effectiveDaoHeart, realmProgress, innerWorld, realms } = data;
  const rank = accountState.current_realm_rank;
  const effectiveStageRank =
    previewRank !== null ? Math.max(1, Math.min(rank, previewRank)) : rank;
  const stageRealm = realms.find((r) => r.rank === effectiveStageRank) ?? realmProgress.currentRealm;
  const daoHeartScore = effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score;
  const tribulationActive = (effectiveDaoHeart?.activeDebuff ?? 0) > 0;
  const unitMode = unitOverride ?? innerWorld.preferredUnitMode;

  async function handleToggleUnitMode(nextMode: InnerWorldUnitMode) {
    setUnitOverride(nextMode);
    if (isOffline) return;
    try {
      await apiFetchJson('/api/inner-world/preferences', {
        method: 'PATCH',
        body: { preferredUnitMode: nextMode },
      });
      await refreshBootstrap(true);
    } catch {
      // Keep optimistic toggle locally; next sync reconciles
    }
  }

  function emitAction(kind: InnerWorldActionEvent['kind'], accentHex?: string) {
    setActionEvent((prev) => ({ key: (prev?.key ?? 0) + 1, kind, accentHex }));
  }

  function handleScopeChange(nextScope: 'total' | 'primary' | 'cells') {
    setScope(nextScope);
    emitAction('scope');
  }

  function handlePreviewRankChange(nextRank: number | null) {
    setPreviewRank(nextRank);
    emitAction('scope');
  }

  async function handleLandmarkUpgrade() {
    playFeedbackSound();
    emitAction('upgrade');
    await refreshBootstrap(true);
  }

  async function handleFoundationRefined(accentHex?: string) {
    playFeedbackSound();
    emitAction('refine', accentHex);
    await refreshBootstrap(true);
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
            العالم الداخلي والـ 50 تريليون خلية
          </h2>
          <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            {innerWorld.weather.descAr}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="tabular inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--jade-border)',
              color: 'var(--jade)',
            }}
          >
            <IconSparkles size={14} />
            <span>
              جوهر العالم: <bdi dir="ltr">{formatNumber(accountState.world_essence)}</bdi>
            </span>
          </div>

          <div
            role="group"
            aria-label="نمط عرض الأرقام الكونية"
            className="inline-flex rounded-xl border p-0.5 text-xs"
            style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline-strong)' }}
          >
            <button
              type="button"
              aria-pressed={unitMode === 'cosmic'}
              onClick={() => handleToggleUnitMode('cosmic')}
              className="tap-target rounded-lg px-2.5 py-1 text-xs font-semibold"
              style={{
                background: unitMode === 'cosmic' ? 'var(--jade)' : 'transparent',
                color: unitMode === 'cosmic' ? 'var(--jade-contrast)' : 'var(--ink-muted)',
              }}
            >
              وحدات الصقل
            </button>
            <button
              type="button"
              aria-pressed={unitMode === 'scientific'}
              onClick={() => handleToggleUnitMode('scientific')}
              className="tap-target rounded-lg px-2.5 py-1 text-xs font-semibold"
              style={{
                background: unitMode === 'scientific' ? 'var(--jade)' : 'transparent',
                color: unitMode === 'scientific' ? 'var(--jade-contrast)' : 'var(--ink-muted)',
              }}
            >
              ترقيم علمي
            </button>
          </div>
        </div>
      </div>

      {/* Hero Stage (3D Animated Cultivator) + Three-Path Equilibrium & Foundation Panel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.45fr_1fr]">
        <InnerWorld3DStage
          rank={effectiveStageRank}
          currentRank={rank}
          onPreviewRankChange={handlePreviewRankChange}
          realmNameAr={stageRealm.name_ar}
          realmTier={stageRealm.tier}
          daoHeartScore={daoHeartScore}
          tribulationActive={tribulationActive}
          weatherLabelAr={innerWorld.weather.labelAr}
          weatherTone={innerWorld.weather.tone}
          fledglingColorLevel={innerWorld.fledglingColorLevel}
          immortalPotentialTier={innerWorld.immortalPotentialTier}
          landmarks={innerWorld.landmarks}
          awakenedCellsRatioPct={innerWorld.cells.ratioPct}
          scope={scope}
          onScopeChange={handleScopeChange}
          actionEvent={actionEvent}
          paused={overlay !== null}
          motionMode={motionMode}
        />

        <InnerWorldBalancePanel
          innerWorld={innerWorld}
          rank={rank}
          worldEssence={accountState.world_essence}
          isOffline={isOffline}
          onRefined={handleFoundationRefined}
          pushToast={pushToast}
        />
      </div>

      {/* Cosmic Scale Ledger & Cultivator Census Pyramid */}
      <InnerWorldCosmicLedger
        innerWorld={innerWorld}
        rank={rank}
        scope={scope}
        unitMode={unitMode}
      />

      {/* 6 Upgradeable Landmarks */}
      <InnerWorldLandmarksGrid
        landmarks={innerWorld.landmarks}
        rank={rank}
        worldEssence={accountState.world_essence}
        isOffline={isOffline}
        onUpgraded={handleLandmarkUpgrade}
        pushToast={pushToast}
      />
    </div>
  );
}
