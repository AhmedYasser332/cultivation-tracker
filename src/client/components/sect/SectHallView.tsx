'use client';

import { useState } from 'react';
import { MissionRow } from './MissionRow';
import { ClaimAllButton } from './ClaimAllButton';
import { FocusCurveChart } from './FocusCurveChart';
import { IconSparkles } from '@/client/components/icons';
import { DaoChronicleSection } from '@/client/components/sect/DaoChronicleSection';
import { JourneyHeatmap } from '@/client/components/sect/JourneyHeatmap';
import { StaminaBadgesGrid } from '@/client/components/sect/StaminaBadgesGrid';
import { useCultivationData } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
const tabs = ['المهام والرتبة', 'رحلة الصقل والتحليلات'];

export function SectHallView() {
  const { data } = useCultivationData();
  const [tab, selectTab] = useState(0);

  if (!data || !data.sectSnapshot) return null;

  const { sectSnapshot, accountState, journeyHeatmap, staminaBadges, breakthroughChronicle } = data;
  const { rank, missions } = sectSnapshot;
  const dailyMissions = missions.filter((m) => m.periodType === 'daily');
  const weeklyMissions = missions.filter((m) => m.periodType === 'weekly');

  return (
    <div className="space-y-4">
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
              title="تطوير العالم الداخلي"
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
          <div className="flex flex-wrap justify-between gap-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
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

      <div role="tablist" aria-label="أقسام الطائفة" className="grid grid-cols-2 gap-2 sm:flex">
        {tabs.map((label, index) => (
          <button type="button" role="tab" key={label} id={'sect-tab-' + index}
            aria-selected={tab === index} tabIndex={tab === index ? 0 : -1} aria-controls={'sect-panel-' + index}
            className="ct-seg-btn tap-target rounded-full border px-3 text-sm font-semibold"
            data-active={tab === index} onClick={() => selectTab(index)}
            onKeyDown={event => {
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1
                : ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 1 - index : null;
              if (next === null) return;
              event.preventDefault();
              selectTab(next);
              document.getElementById('sect-tab-' + next)?.focus();
            }}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" tabIndex={0} id="sect-panel-0" aria-labelledby="sect-tab-0" hidden={tab !== 0}>
        {tab === 0 && <div className="space-y-4">
          <ClaimAllButton missions={[...dailyMissions, ...weeklyMissions]} />
          {[dailyMissions, weeklyMissions].map((group, index) => (
            <section key={index} className="space-y-3">
              <h3 className="m-0 text-lg font-bold">{index === 0 ? 'مهام الطائفة اليومية' : 'التكليفات الأسبوعية'}</h3>
              <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${index === 0 ? 'lg:grid-cols-3' : ''}`}>
                {group.map(mission => <MissionRow key={mission.claimKey} mission={mission} />)}
              </div>
            </section>
          ))}
        </div>}
      </div>
      <div role="tabpanel" tabIndex={0} id="sect-panel-1" aria-labelledby="sect-tab-1" hidden={tab !== 1}>
        {tab === 1 && <div className="space-y-4">
          {!!journeyHeatmap?.length && <JourneyHeatmap days={journeyHeatmap} />}
          <FocusCurveChart />
          {!!staminaBadges?.length && <StaminaBadgesGrid badges={staminaBadges} />}
          <DaoChronicleSection entries={breakthroughChronicle ?? []} />
        </div>}
      </div>
    </div>
  );
}
