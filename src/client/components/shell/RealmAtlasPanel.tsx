'use client';

import { useMemo, useState } from 'react';
import { IconCheck, IconPanelRight, IconSparkles } from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import { scaleQiThreshold } from '@/domain/realms';
import type { RealmDefinition } from '@/domain/types';

export function RealmAtlasPanel({
  variant = 'desktop',
}: {
  variant?: 'desktop' | 'mobile';
}) {
  const { data, atlasState, setAtlasState } = useCultivation();
  const [showAll, setShowAll] = useState(false);
  const [selectedRank, setSelectedRank] = useState<number | null>(null);

  const currentRank = data?.accountState.current_realm_rank ?? 1;
  const pacingScale = data?.settings.progression.realm_pacing_scale ?? 1;

  const visibleRealms = useMemo(() => {
    const realms = data?.realms ?? [];
    if (showAll) return realms;
    return realms.filter((r) => Math.abs(r.rank - currentRank) <= 4);
  }, [data?.realms, showAll, currentRank]);

  if (!data) return null;

  const inspectedRealm: RealmDefinition | undefined =
    data.realms.find((r) => r.rank === (selectedRank ?? currentRank)) ?? data.realms[0];

  // Desktop hidden state -> 0px
  if (variant === 'desktop' && atlasState === 'hidden') {
    return null;
  }

  // Desktop collapsed numbered rail (72px)
  if (variant === 'desktop' && atlasState === 'collapsed') {
    return (
      <aside
        aria-label="أطلس المراتب المصغر"
        className="sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col items-center border-e py-3 lg:flex"
        style={{
          background: 'var(--spine-bg)',
          borderColor: 'var(--spine-border)',
          color: 'var(--spine-ink)',
        }}
      >
        <button
          type="button"
          onClick={() => setAtlasState('expanded')}
          aria-label="توسيع أطلس المراتب"
          className="tap-target mb-3 inline-flex items-center justify-center rounded-xl border"
          style={{
            background: 'var(--spine-surface)',
            borderColor: 'var(--spine-border)',
            color: 'var(--spine-accent)',
          }}
        >
          <IconPanelRight size={18} />
        </button>

        <div className="flex flex-1 flex-col items-center gap-1.5 overflow-y-auto px-2 py-1">
          {data.realms.map((r) => {
            const isCurrent = r.rank === currentRank;
            const isPassed = r.rank < currentRank;
            return (
              <button
                key={r.rank}
                type="button"
                onClick={() => {
                  setSelectedRank(r.rank);
                  setAtlasState('expanded');
                }}
                title={`${r.rank}. ${r.name_ar}`}
                className="tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition-colors"
                style={{
                  background: isCurrent
                    ? 'var(--spine-accent)'
                    : isPassed
                      ? 'var(--spine-surface)'
                      : 'transparent',
                  borderColor: isCurrent ? 'var(--spine-accent)' : 'var(--spine-border)',
                  color: isCurrent
                    ? 'var(--sky-bg)'
                    : isPassed
                      ? 'var(--spine-gold)'
                      : 'var(--spine-muted)',
                }}
              >
                <bdi dir="ltr">{r.rank}</bdi>
              </button>
            );
          })}
        </div>
      </aside>
    );
  }

  // Expanded Desktop Spine (300px) OR Mobile Collapsible Strip
  const isMobile = variant === 'mobile';
  return (
    <aside
      aria-label="أطلس المراتب الـ 39"
      className={
        isMobile
          ? 'border-b px-4 py-4'
          : 'sticky top-0 hidden h-dvh w-[300px] shrink-0 flex-col border-e lg:flex'
      }
      style={{
        background: 'var(--spine-bg)',
        borderColor: 'var(--spine-border)',
        color: 'var(--spine-ink)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 px-4 py-3"
        style={{ borderBottom: '1px solid var(--spine-border)' }}
      >
        <div>
          <h2 className="m-0 text-base font-bold" style={{ color: 'var(--spine-ink)' }}>
            أطلس المراتب
          </h2>
          <p className="m-0 text-xs" style={{ color: 'var(--spine-muted)' }}>
            المرتبة الحالية <bdi dir="ltr">#{currentRank}</bdi> من 39
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="min-h-[36px] rounded-lg border px-2.5 text-xs font-medium"
            style={{
              background: 'var(--spine-surface)',
              borderColor: 'var(--spine-border)',
              color: 'var(--spine-accent)',
            }}
          >
            {showAll ? 'موقعي ± 4' : 'الكل 39'}
          </button>
        </div>
      </div>

      {/* Realm List */}
      <div
        className={
          isMobile
            ? 'mt-3 max-h-64 space-y-1.5 overflow-y-auto'
            : 'flex-1 space-y-1 overflow-y-auto p-3'
        }
      >
        {visibleRealms.map((realm) => {
          const isCurrent = realm.rank === currentRank;
          const isPassed = realm.rank < currentRank;
          const isInspected = inspectedRealm?.rank === realm.rank;
          const scaledQi = scaleQiThreshold(realm.base_qi_threshold, pacingScale);

          return (
            <button
              key={realm.rank}
              type="button"
              onClick={() => setSelectedRank(realm.rank)}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start"
              style={{
                background: isCurrent
                  ? 'var(--spine-surface)'
                  : isInspected
                    ? 'rgba(255,255,255,0.04)'
                    : 'transparent',
                borderColor: isCurrent
                  ? 'var(--spine-accent)'
                  : isInspected
                    ? 'var(--spine-gold)'
                    : 'var(--spine-border)',
              }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                  style={{
                    background: isCurrent
                      ? 'var(--spine-accent)'
                      : isPassed
                        ? 'var(--spine-surface)'
                        : 'transparent',
                    color: isCurrent
                      ? 'var(--sky-bg)'
                      : isPassed
                        ? 'var(--spine-gold)'
                        : 'var(--spine-muted)',
                    border: isCurrent ? 'none' : '1px solid var(--spine-border)',
                  }}
                >
                  {isPassed ? <IconCheck size={13} /> : <bdi dir="ltr">{realm.rank}</bdi>}
                </span>
                <div className="min-w-0">
                  <div
                    className="truncate text-sm font-semibold"
                    style={{
                      color: isCurrent
                        ? 'var(--spine-ink)'
                        : isPassed
                          ? 'var(--spine-muted)'
                          : 'var(--spine-ink)',
                    }}
                  >
                    {realm.name_ar}
                  </div>
                  <div className="truncate text-[11px]" style={{ color: 'var(--spine-muted)' }}>
                    {realm.tier}
                  </div>
                </div>
              </div>
              <span
                className="tabular shrink-0 text-[11px]"
                style={{ color: isCurrent ? 'var(--spine-gold)' : 'var(--spine-muted)' }}
              >
                <bdi dir="ltr">{formatNumber(scaledQi)}</bdi>
              </span>
            </button>
          );
        })}
      </div>

      {/* Pinned Realm Inspector */}
      {inspectedRealm ? (
        <div
          className="mt-3 rounded-xl border p-3.5 lg:m-3 lg:mt-0"
          style={{
            background: 'var(--spine-surface)',
            borderColor: 'var(--spine-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--spine-gold)' }}>
              المرتبة <bdi dir="ltr">#{inspectedRealm.rank}</bdi>
            </span>
            <span className="tabular text-xs" style={{ color: 'var(--spine-accent)' }}>
              <bdi dir="ltr">
                {formatNumber(scaleQiThreshold(inspectedRealm.base_qi_threshold, pacingScale))} Qi
              </bdi>
            </span>
          </div>
          <div className="mt-1 text-sm font-bold" style={{ color: 'var(--spine-ink)' }}>
            {inspectedRealm.name_ar}
          </div>
          <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--spine-muted)' }}>
            {inspectedRealm.lore_summary}
          </p>
          <div
            className="mt-2 flex items-start gap-1.5 border-t pt-2 text-[11px]"
            style={{ borderColor: 'var(--spine-border)', color: 'var(--spine-muted)' }}
          >
            <IconSparkles size={13} className="mt-0.5 shrink-0" />
            <span>{inspectedRealm.breakthrough_sign}</span>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
