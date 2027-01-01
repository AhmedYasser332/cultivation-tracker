'use client';

import { BreakthroughRitual } from './BreakthroughRitual';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconSparkles } from '@/client/components/icons';
import type { InnerWorldActionEvent } from '@/client/components/inner-world/InnerWorld3DStage';
import { InnerWorldBalancePanel } from '@/client/components/inner-world/InnerWorldBalancePanel';
import { InnerWorldCosmicLedger } from '@/client/components/inner-world/InnerWorldCosmicLedger';
import { InnerWorldLandmarksGrid } from '@/client/components/inner-world/InnerWorldLandmarksGrid';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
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

export function InnerWorldView({ isActive = true }: { isActive?: boolean }) {
  const { data, emitStageEvent, isOffline, refreshBootstrap, pushToast, playFeedbackSound } = useCultivationData();
  const { destination, overlay, setOverlay, atlasOpen, activeBreakthroughCelebration, latestStageEvent, motionMode } = useCultivationUi();

  const ritual = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!destination.ritual) return;
    const frame = requestAnimationFrame(() => ritual.current?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [destination]);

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
  const effectiveStageRank = activeBreakthroughCelebration?.toRank ?? Math.max(1, Math.min(rank, previewRank ?? rank));
  const returnToLive = () => setPreviewRank(null);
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

  function scan() {
    setActionEvent({ key: -performance.now(), kind: 'scope', atMs: Date.now() });
  }

  function handleScopeChange(nextScope: 'total' | 'primary' | 'cells') {
    setScope(nextScope);
    scan();
  }

  function handlePreviewRankChange(nextRank: number | null) {
    setPreviewRank(nextRank);
    scan();
  }

  async function handleLandmarkUpgrade(nameAr: string, cost?: number) {
    playFeedbackSound();
    emitStageEvent('upgrade', { titleAr: 'تمت ترقية ' + nameAr, deltas: { essence: -(cost ?? 0) } });
    await refreshBootstrap(true);
  }

  async function handleFoundationRefined(accentHex?: string, cost?: number, subtitleAr?: string) {
    playFeedbackSound();
    emitStageEvent('refine', { titleAr: 'اكتمل صقل الأساس', subtitleAr, accentHex, deltas: { essence: -(cost ?? 0) } });
    await refreshBootstrap(true);
  }

  return (
    <div className="space-y-6">
      <InnerWorld3DStage
        promoted={Boolean(activeBreakthroughCelebration)}
        mode={activeBreakthroughCelebration ? 'breakthrough' : 'sanctum'}
        fromRank={activeBreakthroughCelebration?.fromRank}
        breakthroughKey={activeBreakthroughCelebration?.key}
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
        equippedAura={
          data.equippedAura
            ? data.equippedAura.startsWith('aura_')
              ? data.equippedAura
              : `aura_${data.equippedAura}`
            : null
        }
        actionEvent={actionEvent && (actionEvent.atMs ?? 0) > (latestStageEvent?.atMs ?? 0) ? actionEvent : latestStageEvent}
        paused={!isActive || atlasOpen || (overlay !== null && !activeBreakthroughCelebration)}
        motionMode={motionMode}
      />

      <div ref={ritual}><BreakthroughRitual onOpen={() => {
        returnToLive();
        setOverlay('breakthrough');
      }} /></div>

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

      <InnerWorldBalancePanel
        innerWorld={innerWorld}
        rank={rank}
        worldEssence={accountState.world_essence}
        foundationDiscountBp={data.foundationDiscountBp ?? 0}
        isOffline={isOffline}
        onBeforeAction={returnToLive}
        onRefined={handleFoundationRefined}
        pushToast={pushToast}
      />

      {/* 6 Upgradeable Landmarks */}
      <InnerWorldLandmarksGrid
        landmarks={innerWorld.landmarks}
        rank={rank}
        worldEssence={accountState.world_essence}
        landmarkDiscountBp={data.landmarkDiscountBp ?? 0}
        isOffline={isOffline}
        onBeforeAction={returnToLive}
        onUpgraded={handleLandmarkUpgrade}
        pushToast={pushToast}
      />

      {/* Cosmic Scale Ledger & Cultivator Census Pyramid */}
      <InnerWorldCosmicLedger
        innerWorld={innerWorld}
        rank={rank}
        scope={scope}
        unitMode={unitMode}
      />

    </div>
  );
}
