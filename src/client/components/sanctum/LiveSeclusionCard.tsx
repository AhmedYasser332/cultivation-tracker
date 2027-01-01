'use client';

import { useEffect, useState } from 'react';
import { IconClock, IconSparkles } from '@/client/components/icons';
import type { ActiveSeclusionSnapshot, SettingsConfig } from '@/domain/types';
import type { SessionOffer, TimedOffer } from '@/domain/shop/model';
import type { TogglProjectRow } from '@/client/types/bootstrap';
import { computeLiveSeclusionProgress, SECLUSION_CHECKPOINTS_MIN } from '@/domain/gamification';
import { formatHmsDuration, formatNumber } from '@/domain/i18n/ar';
import { getProjectWeight } from '@/domain/seclusion';

interface Props {
  activeSeclusion: ActiveSeclusionSnapshot;
  settings: SettingsConfig;
  togglProjects: TogglProjectRow[];
  daoHeartBonusPct: number;
  meridianElixirCharges: number;
  sessionOffer?: SessionOffer | null;
  timedOffer?: TimedOffer | null;
  graceMinutes?: number;
  extendedSandglassToday: boolean;
  innerWorldQiBonusPct?: number;
  innerWorldStoneBonusPct?: number;
}

const CHECKPOINT_LABELS = ['30د', '1س', '1.5س', '2س', '2.5س', '3س', '3.5س', '4س'];

export function LiveSeclusionCard({
  activeSeclusion,
  settings,
  togglProjects,
  daoHeartBonusPct,
  meridianElixirCharges,
  sessionOffer,
  timedOffer,
  graceMinutes,
  extendedSandglassToday,
  innerWorldQiBonusPct = 0,
  innerWorldStoneBonusPct = 0,
}: Props) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const startMs = Date.parse(activeSeclusion.start_at);
  const elapsedSeconds = Number.isFinite(startMs) ? Math.max(0, Math.floor((nowMs - startMs) / 1000)) : 0;

  const project =
    activeSeclusion.project_id !== null
      ? togglProjects.find((p) => p.toggl_project_id === activeSeclusion.project_id) ?? null
      : null;

  const weight = getProjectWeight(activeSeclusion.project_id, settings.toggl.project_weights);
  const willUseElixir = meridianElixirCharges > 0 && elapsedSeconds >= 900;
  const elixirQiCap = settings.pavilion.meridian_elixir_qi_cap ?? 250;
  const progress = computeLiveSeclusionProgress({
    elapsedSeconds,
    qiBrackets: settings.toggl.qi_brackets,
    stoneBrackets: settings.toggl.stone_brackets,
    projectWeight: weight,
    stoneWeightCap: settings.toggl.stone_project_weight_cap,
    daoHeartBonusPct,
    sessionOffer,
    timedOffer,
    startAtMs: Number.isFinite(startMs) ? startMs : undefined,
    endAtMs: nowMs,
    qiMultiplier: willUseElixir ? 1.25 : 1,
    elixirQiCap,
    innerWorldQiBonusPct,
    innerWorldStoneBonusPct,
  });
  const effectiveGraceMin =
    graceMinutes ?? (extendedSandglassToday ? Math.max(settings.toggl.micro_break_grace_minutes, 15) : settings.toggl.micro_break_grace_minutes);

  const nextLabel =
    progress.nextMilestoneMin !== null
      ? CHECKPOINT_LABELS[SECLUSION_CHECKPOINTS_MIN.indexOf(progress.nextMilestoneMin as (typeof SECLUSION_CHECKPOINTS_MIN)[number])] ??
        `${progress.nextMilestoneMin}د`
      : null;

  return (
    <section
      aria-label="خلوة تركيز نشطة الآن"
      className="space-y-3 rounded-2xl border p-4 sm:p-5"
      style={{
        background: progress.isUrgentPush ? 'var(--gold-wash)' : 'var(--jade-wash)',
        borderColor: progress.isUrgentPush ? 'var(--gold-border)' : 'var(--jade-border)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: progress.isUrgentPush ? 'var(--gold)' : 'var(--jade)' }}
            />
            <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
              خلوة نشطة الآن
            </span>
            {project ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ background: project.color || 'var(--jade)' }}
                />
                <bdi>{project.name}</bdi>
              </span>
            ) : null}
            {sessionOffer && sessionOffer.charges > 0 && progress.sessionStatus !== 'expired' ? (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: 'var(--surface-lift)',
                  color: progress.sessionStatus === 'active' ? 'var(--jade)' : 'var(--gold)',
                }}
              >
                <IconSparkles size={12} />
                <span>
                  {sessionOffer.title || 'إكسير'}{' '}
                  <bdi dir="ltr">×{(sessionOffer.mult_milli / 1000).toFixed(2)}</bdi>
                  {progress.sessionStatus === 'active' ? (
                    <> · <bdi dir="ltr">+{formatNumber(progress.sessionExtra)} Qi</bdi></>
                  ) : progress.sessionStatus === 'waiting_15m' ? (
                    <> · يتفعّل عند 15د (سقف <bdi dir="ltr">+{formatNumber(sessionOffer.cap)} Qi</bdi>)</>
                  ) : progress.sessionStatus === 'armed_for_next' ? (
                    <> · محفوظ للجلسة القادمة</>
                  ) : (
                    <> (سقف <bdi dir="ltr">+{formatNumber(sessionOffer.cap)} Qi</bdi>)</>
                  )}
                </span>
              </span>
            ) : sessionOffer === undefined && meridianElixirCharges > 0 ? (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--surface-lift)', color: 'var(--jade)' }}
              >
                <IconSparkles size={12} />
                <span>إكسير الميريديان ×1.25 (سقف +{elixirQiCap} Qi)</span>
              </span>
            ) : null}
            {timedOffer && timedOffer.remainingQi > 0 && progress.timedStatus !== 'expired' ? (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--surface-lift)', color: 'var(--gold)' }}
              >
                <IconSparkles size={12} />
                <span>
                  {timedOffer.title || 'تركيز عميق'}{' '}
                  <bdi dir="ltr">+{(timedOffer.bp / 100).toFixed(0)}%</bdi>
                  {progress.timedStatus === 'active' ? (
                    <> · <bdi dir="ltr">+{formatNumber(progress.timedExtra)} Qi</bdi></>
                  ) : progress.timedStatus === 'waiting_15m' ? (
                    <> · يتفعّل عند 15د</>
                  ) : progress.timedStatus === 'armed_for_next' ? (
                    <> · للجلسة القادمة</>
                  ) : (
                    <> (متبقٍ <bdi dir="ltr">{formatNumber(timedOffer.remainingQi)} Qi</bdi>)</>
                  )}
                </span>
              </span>
            ) : null}
            {effectiveGraceMin > settings.toggl.micro_break_grace_minutes ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--surface-lift)', color: 'var(--gold)' }}
              >
                استراحة <bdi dir="ltr">{effectiveGraceMin}</bdi>د مفعّلة
              </span>
            ) : null}
          </div>
          {activeSeclusion.description ? (
            <div className="truncate text-xs" style={{ color: 'var(--ink-soft)' }}>
              {activeSeclusion.description}
            </div>
          ) : null}
        </div>

        <div className="text-end">
          <div
            className="tabular inline-flex items-center gap-1.5 text-2xl font-bold"
            style={{ color: progress.isUrgentPush ? 'var(--gold)' : 'var(--jade)' }}
          >
            <IconClock size={18} />
            <bdi dir="ltr">{formatHmsDuration(elapsedSeconds)}</bdi>
          </div>
          <div className="tabular mt-0.5 flex flex-wrap justify-end gap-2 text-xs font-semibold">
            <span style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">≈ +{formatNumber(progress.estimatedQi)} Qi</bdi>
            </span>
            <span style={{ color: 'var(--gold)' }}>
              <bdi dir="ltr">+{formatNumber(progress.estimatedStones)} حجر</bdi>
            </span>
          </div>
        </div>
      </div>

      <div dir="rtl" className="px-4 py-2">
        <div role="progressbar" aria-label="محطات الخلوة" aria-valuemin={0} aria-valuemax={240}
          aria-valuenow={Math.min(240, Math.floor(elapsedSeconds / 60))}
          className="relative mb-7 h-1.5 rounded-full bg-(--hairline-strong)">
          <div className="h-full rounded-full bg-(--jade) transition-[width] duration-1000 motion-reduce:transition-none"
            style={{ width: Math.min(100, elapsedSeconds / 144) + '%' }} />
          {SECLUSION_CHECKPOINTS_MIN.map((minutes, i) => (
            <span key={minutes} className="absolute top-1/2 flex w-8 -translate-y-1.5 translate-x-1/2 flex-col items-center gap-1 text-[10px]"
              style={{ insetInlineStart: minutes / 2.4 + '%' }}>
              <span className="size-3 rounded-full border-2" style={{
                borderColor: progress.nextMilestoneMin === minutes ? 'var(--gold)' : 'var(--jade)',
                background: elapsedSeconds >= minutes * 60 ? 'var(--jade)' : 'var(--surface-lift)',
              }} />
              {CHECKPOINT_LABELS[i]}
            </span>
          ))}
        </div>
      </div>

      {/* Next Jump Countdown / Urgency Push Prompt */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="tabular font-semibold" style={{ color: 'var(--ink)' }}>
          المضاعف الحالي:{' '}
          <span style={{ color: 'var(--jade)' }}>
            <bdi dir="ltr">×{progress.currentQiMult.toFixed(2)} Qi</bdi>
          </span>{' '}
          •{' '}
          <span style={{ color: 'var(--gold)' }}>
            <bdi dir="ltr">×{progress.currentStoneMult.toFixed(2)} أحجار</bdi>
          </span>
        </div>
        <div className="tabular font-semibold" style={{ color: progress.isUrgentPush ? 'var(--gold)' : 'var(--ink-soft)' }}>
          {progress.isPastFourHours ? (
            <span>تجاوزت 4 ساعات — ممتاز! يُنصح باستراحة حقيقية قريباً.</span>
          ) : progress.secondsToNextMilestone !== null && nextLabel ? (
            <span>
              {progress.isUrgentPush ? 'شدّ حيلك! ' : ''}
              متبقي <bdi dir="ltr">{formatHmsDuration(progress.secondsToNextMilestone)}</bdi> على محطة{' '}
              <strong>{nextLabel}</strong>
              {progress.nextQiMult ? (
                <>
                  {' '}
                  (<bdi dir="ltr">×{progress.nextQiMult.toFixed(2)}</bdi>)
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
