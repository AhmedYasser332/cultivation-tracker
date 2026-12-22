'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconCheck, IconSparkles } from '@/client/components/icons';
import { DaoChronicleSection } from '@/client/components/sect/DaoChronicleSection';
import { JourneyHeatmap } from '@/client/components/sect/JourneyHeatmap';
import { StaminaBadgesGrid } from '@/client/components/sect/StaminaBadgesGrid';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import type { SectMissionEvaluation } from '@/domain/sect';

export function SectHallView() {
  const { data, isOffline, refreshBootstrap, pushToast, playFeedbackSound } = useCultivation();
  const [claimingKey, setClaimingKey] = useState<string | null>(null);

  if (!data || !data.sectSnapshot) return null;

  const { sectSnapshot, accountState, journeyHeatmap, staminaBadges, breakthroughChronicle } = data;
  const { rank, missions } = sectSnapshot;
  const dailyMissions = missions.filter((m) => m.periodType === 'daily');
  const weeklyMissions = missions.filter((m) => m.periodType === 'weekly');

  async function handleClaim(mission: SectMissionEvaluation) {
    if (claimingKey || isOffline || !mission.completed || mission.claimed) return;
    setClaimingKey(mission.claimKey);
    try {
      await apiFetchJson('/api/sect/missions/claim', {
        method: 'POST',
        body: { missionId: mission.id, periodType: mission.periodType },
      });
      playFeedbackSound();
      pushToast(`تم استلام مكافأة «${mission.titleAr}» بنجاح`, 'success');
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        pushToast(
          err.payload.error === 'ALREADY_CLAIMED'
            ? 'تم استلام هذه المهمة بالفعل'
            : err.payload.error === 'MISSION_NOT_COMPLETED'
              ? 'المهمة لم تكتمل بعد'
              : err.message,
          'warning'
        );
      }
    } finally {
      setClaimingKey(null);
    }
  }

  const renderMissionCard = (m: SectMissionEvaluation) => {
    const pct = Math.min(100, Math.round((m.currentValue / Math.max(1, m.targetValue)) * 100));
    return (
      <div
        key={m.claimKey}
        className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
        style={{
          background: m.claimed ? 'var(--surface)' : 'var(--surface-lift)',
          borderColor: m.completed && !m.claimed ? 'var(--jade-border)' : 'var(--hairline)',
        }}
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h4 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                {m.titleAr}
              </h4>
              {m.isBonusScroll ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                >
                  لفيفة إضافية
                </span>
              ) : null}
            </div>
            <span className="tabular text-xs font-semibold" style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">
                {m.currentValue}/{m.targetValue}
              </bdi>{' '}
              {m.unitAr}
            </span>
          </div>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            {m.descriptionAr}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--hairline)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, background: m.completed ? 'var(--jade)' : 'var(--gold)' }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2" style={{ borderTop: '1px solid var(--hairline)' }}>
          <div className="tabular flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            {m.rewards.essence > 0 ? (
              <span style={{ color: 'var(--jade)' }}>+{m.rewards.essence} جوهر</span>
            ) : null}
            {m.rewards.contribution > 0 ? (
              <span style={{ color: 'var(--ink-soft)' }}>+{m.rewards.contribution} مساهمة</span>
            ) : null}
            {m.rewards.qi > 0 ? (
              <span style={{ color: 'var(--jade)' }}>
                <bdi dir="ltr">+{m.rewards.qi} Qi</bdi>
              </span>
            ) : null}
            {m.rewards.stones > 0 ? (
              <span style={{ color: 'var(--gold)' }}>+{m.rewards.stones} حجر</span>
            ) : null}
          </div>

          {m.claimed ? (
            <span
              className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              <IconCheck size={14} />
              <span>تم الاستلام</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={!m.completed || isOffline || claimingKey !== null}
              onClick={() => handleClaim(m)}
              className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              {claimingKey === m.claimKey ? 'جارٍ الاستلام...' : m.completed ? 'استلام المكافأة' : 'قيد الإنجاز'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Sect Rank & Resources Banner */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--gold)' }}>
              <IconSparkles size={15} />
              <span>قاعة الطائفة</span>
            </div>
            <h2 className="m-0 font-display text-2xl font-bold" style={{ color: 'var(--ink)' }}>
              {sectSnapshot.sectName}
            </h2>
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              الرتبة الحالية:{' '}
              <strong style={{ color: 'var(--jade)' }}>{rank.current.name_ar}</strong> (
              <bdi dir="ltr">#{rank.current.rank}/6</bdi>)
              {rank.next ? ` • القادم: ${rank.next.name_ar}` : ' • أعلى رتبة في الطائفة'}
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <div
              className="rounded-xl border px-3.5 py-2 text-center"
              style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
            >
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                مساهمة الطائفة
              </div>
              <div className="tabular text-lg font-bold" style={{ color: 'var(--ink)' }}>
                <bdi dir="ltr">{formatNumber(accountState.sect_contribution ?? 0)}</bdi>
              </div>
            </div>

            <div
              className="rounded-xl border px-3.5 py-2 text-center"
              style={{ background: 'var(--jade-wash)', borderColor: 'var(--jade-border)' }}
              title="مورد محجوز لتطوير العالم الداخلي (الدفعة الثانية)"
            >
              <div className="text-[11px]" style={{ color: 'var(--jade)' }}>
                جوهر العالم
              </div>
              <div className="tabular text-lg font-bold" style={{ color: 'var(--jade)' }}>
                <bdi dir="ltr">{formatNumber(accountState.world_essence ?? 0)}</bdi>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
            <span>التقدم نحو الرتبة التالية (يفتح كنوزاً أندر في المتجر)</span>
            <span className="tabular font-semibold">
              {rank.next ? `متبقي ${formatNumber(rank.contributionToNext)} مساهمة` : '100%'}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--hairline)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${rank.progressPct}%`, background: 'var(--jade)' }}
            />
          </div>
        </div>
      </section>

      {/* Daily Missions */}
      <section className="space-y-3">
        <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          مهام الطائفة اليومية
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dailyMissions.map(renderMissionCard)}
        </div>
      </section>

      {/* Weekly Missions */}
      <section className="space-y-3">
        <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          التكليفات الأسبوعية
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {weeklyMissions.map(renderMissionCard)}
        </div>
      </section>

      {/* 120-Day Journey Heatmap */}
      {journeyHeatmap && journeyHeatmap.length > 0 ? <JourneyHeatmap days={journeyHeatmap} /> : null}

      {/* 12 Stamina & Discipline Badges */}
      {staminaBadges && staminaBadges.length > 0 ? <StaminaBadgesGrid badges={staminaBadges} /> : null}

      {/* Dao Chronicle */}
      <DaoChronicleSection entries={breakthroughChronicle ?? []} />
    </div>
  );
}
