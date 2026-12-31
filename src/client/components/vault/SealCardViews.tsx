'use client';

import { useState } from 'react';
import { completedDays, dailyRewardAtDay, dayMultiplier, type VaultScalingContext } from '@/domain/vault/curve';
import type { HabitCard, VaultViewMode } from '@/domain/vault/contracts';
import type { Lease } from '@/client/vault/lease';
import { duration, useClock } from '@/client/vault/time';
import { resources } from '@/domain/vault/rules';
import { formatNumber } from '@/domain/i18n/ar';
import { HabitTimer } from './HabitTimer';
import s from './vault.module.css';

export interface SealCardActions {
  disabled: boolean;
  onClaim: (habitId: string) => void;
  onCrisis: (habitId: string) => void;
  onPenalty: (habitId: string) => void;
  onAnalytics: (habitId: string) => void;
}

export interface ReorderControls {
  active: boolean;
  index: number;
  total: number;
  dragging: boolean;
  dragOver: boolean;
  onMove: (from: number, to: number) => void;
  onDragStart: (index: number) => void;
  onDragOver: (index: number) => void;
  onDrop: (index: number) => void;
  onDragEnd: () => void;
}

function ReorderHeader({ reorder, title }: { reorder: ReorderControls; title: string }) {
  if (!reorder.active) return null;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
      style={{ borderColor: 'var(--jade-border)', background: 'var(--surface)' }}
    >
      <div className="flex items-center gap-2 text-xs font-semibold">
        <span aria-hidden="true" style={{ cursor: 'grab', color: 'var(--jade)' }}>⋮⋮</span>
        <span>
          الترتيب <bdi dir="ltr">#{reorder.index + 1}</bdi>
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`تحريك ${title} لأعلى`}
          disabled={reorder.index === 0}
          onClick={() => reorder.onMove(reorder.index, reorder.index - 1)}
          className="text-xs"
        >
          ▲
        </button>
        <button
          type="button"
          aria-label={`تحريك ${title} لأسفل`}
          disabled={reorder.index === reorder.total - 1}
          onClick={() => reorder.onMove(reorder.index, reorder.index + 1)}
          className="text-xs"
        >
          ▼
        </button>
      </div>
    </div>
  );
}

function PendingSummaryPill({ habit }: { habit: HabitCard }) {
  const hasPending = resources.some((k) => habit.pending[k] > 0);
  if (!hasPending) {
    return <small className="opacity-70">لا مستحقات معلّقة</small>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular">
      {habit.pending.qi > 0 && (
        <span style={{ color: 'var(--jade)' }}>
          <bdi dir="ltr">+{formatNumber(habit.pending.qi)}</bdi> تشي
        </span>
      )}
      {habit.pending.stones > 0 && (
        <span style={{ color: 'var(--gold)' }}>
          <bdi dir="ltr">+{formatNumber(habit.pending.stones)}</bdi> حجر
        </span>
      )}
      {habit.pending.essence > 0 && (
        <span style={{ color: 'var(--jade)' }}>
          <bdi dir="ltr">+{formatNumber(habit.pending.essence)}</bdi> جوهر
        </span>
      )}
      {habit.pending.contribution > 0 && (
        <span>
          <bdi dir="ltr">+{formatNumber(habit.pending.contribution)}</bdi> مساهمة
        </span>
      )}
    </span>
  );
}

function cardDragProps(reorder: ReorderControls) {
  if (!reorder.active) return {};
  return {
    draggable: true,
    onDragStart: () => reorder.onDragStart(reorder.index),
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      reorder.onDragOver(reorder.index);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      reorder.onDrop(reorder.index);
    },
    onDragEnd: reorder.onDragEnd,
    style: {
      cursor: 'grab',
      opacity: reorder.dragging ? 0.55 : 1,
      borderColor: reorder.dragOver ? 'var(--jade)' : undefined,
      borderStyle: reorder.dragOver ? 'dashed' : undefined,
    } as React.CSSProperties,
  };
}

export function SealItemView({
  habit,
  viewMode,
  lease,
  scaling,
  actions,
  reorder,
}: {
  habit: HabitCard;
  viewMode: VaultViewMode;
  lease: Lease;
  scaling?: VaultScalingContext;
  actions: SealCardActions;
  reorder: ReorderControls;
}) {
  const now = useClock(lease);
  const [minimalOpen, setMinimalOpen] = useState(false);

  const elapsed = (now - Date.parse(habit.streakStartedAt)) / 1000;
  const days = completedDays(habit.streakStartedAt, now);
  const next = habit.rules.milestones.find((m) => m.day > days);
  const day = days + 1;
  const mult = dayMultiplier(day, habit.rules.growth_rate, habit.rules.cap_mult);
  const nextDaily = dailyRewardAtDay(day, habit.rules, scaling);
  const hasPending = resources.some((k) => habit.pending[k] > 0);
  const dragProps = cardDragProps(reorder);

  if (viewMode === 'cards') {
    return (
      <article className={s.panel} {...dragProps}>
        <ReorderHeader reorder={reorder} title={habit.title} />
        <h2 className="m-0">{habit.title}</h2>
        <HabitTimer habit={habit} lease={lease} scaling={scaling} />
        {!reorder.active && (
          <div className={s.row}>
            <button disabled={actions.disabled || !hasPending} onClick={() => actions.onClaim(habit.id)}>
              أشهد بالصمود — استلام
            </button>
            <button className={s.primary} onClick={() => actions.onCrisis(habit.id)}>
              {habit.crisis ? 'متابعة صدّ الهجمة' : 'صدّ الهجمة'}
            </button>
            <button onClick={() => actions.onPenalty(habit.id)}>انتكاسة / انزلاق</button>
            <button onClick={() => actions.onAnalytics(habit.id)}>التحليلات</button>
          </div>
        )}
        {!reorder.active && !!habit.reasons.length && (
          <details className={s.line}>
            <summary>لماذا اخترت الثبات؟</summary>
            <ul>
              {habit.reasons.map((reason, i) => (
                <li key={i}>{reason}</li>
              ))}
            </ul>
          </details>
        )}
      </article>
    );
  }

  if (viewMode === 'grid') {
    return (
      <article className={s.panel + ' gap-2.5 p-3.5'} {...dragProps}>
        <ReorderHeader reorder={reorder} title={habit.title} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 truncate">{habit.title}</h3>
          <span
            className="rounded-md border px-2 py-0.5 text-xs font-semibold tabular"
            style={{ borderColor: 'var(--hairline-strong)', color: 'var(--jade)' }}
          >
            <bdi dir="ltr">×{mult.toFixed(2)}</bdi>
            {habit.rules.qi_unit === 'bp' && (
              <>
                {' '}· <bdi dir="ltr">{(habit.rules.daily.qi / 100).toFixed(2)}%</bdi>
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <bdi className="text-2xl font-bold tabular" style={{ color: 'var(--jade)' }} dir="ltr">
            {duration(elapsed)}
          </bdi>
          <small className="text-xs">
            اليوم {day}: <bdi dir="ltr">+{formatNumber(nextDaily.qi)} Qi</bdi>
          </small>
        </div>

        {next && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs opacity-80">
              <span>الهدف التالي: يوم {next.day}</span>
              <bdi dir="ltr">{days}/{next.day}</bdi>
            </div>
            <progress value={Math.max(0, elapsed / 86400)} max={next.day} />
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-2" style={{ borderColor: 'var(--hairline)' }}>
          <PendingSummaryPill habit={habit} />
        </div>

        {!reorder.active && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              disabled={actions.disabled || !hasPending}
              onClick={() => actions.onClaim(habit.id)}
              className="text-xs"
            >
              استلام
            </button>
            <button
              className={s.primary + ' text-xs'}
              onClick={() => actions.onCrisis(habit.id)}
            >
              {habit.crisis ? 'متابعة الصدّ' : 'صدّ الهجمة'}
            </button>
            <button onClick={() => actions.onPenalty(habit.id)} className="text-xs">
              انتكاسة / انزلاق
            </button>
            <button onClick={() => actions.onAnalytics(habit.id)} className="text-xs">
              التحليلات
            </button>
          </div>
        )}
      </article>
    );
  }

  if (viewMode === 'compact') {
    return (
      <article
        className="flex flex-col gap-2 rounded-2xl border p-3"
        style={{
          background: 'var(--surface-lift)',
          borderColor: reorder.dragOver ? 'var(--jade)' : 'var(--hairline)',
          borderStyle: reorder.dragOver ? 'dashed' : 'solid',
          opacity: reorder.dragging ? 0.55 : 1,
          cursor: reorder.active ? 'grab' : undefined,
        }}
        {...(reorder.active
          ? {
              draggable: true,
              onDragStart: () => reorder.onDragStart(reorder.index),
              onDragOver: (e: React.DragEvent) => {
                e.preventDefault();
                reorder.onDragOver(reorder.index);
              },
              onDrop: (e: React.DragEvent) => {
                e.preventDefault();
                reorder.onDrop(reorder.index);
              },
              onDragEnd: reorder.onDragEnd,
            }
          : {})}
      >
        <ReorderHeader reorder={reorder} title={habit.title} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <strong className="text-base">{habit.title}</strong>
            <bdi className="text-base font-bold tabular" style={{ color: 'var(--jade)' }} dir="ltr">
              {duration(elapsed)}
            </bdi>
            {next && (
              <span
                className="rounded-md border px-1.5 py-0.5 text-xs tabular opacity-80"
                style={{ borderColor: 'var(--hairline-strong)' }}
              >
                هدف <bdi dir="ltr">{days}/{next.day}</bdi>
              </span>
            )}
            <PendingSummaryPill habit={habit} />
          </div>

          {!reorder.active && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                disabled={actions.disabled || !hasPending}
                onClick={() => actions.onClaim(habit.id)}
                className="text-xs"
              >
                استلام
              </button>
              <button className={s.primary + ' text-xs'} onClick={() => actions.onCrisis(habit.id)}>
                {habit.crisis ? 'متابعة' : 'صدّ'}
              </button>
              <button onClick={() => actions.onPenalty(habit.id)} className="text-xs">
                انتكاسة
              </button>
              <button onClick={() => actions.onAnalytics(habit.id)} className="text-xs">
                تحليلات
              </button>
            </div>
          )}
        </div>
      </article>
    );
  }

  // 'minimal' — calm low-distraction tiles
  const hms = duration(elapsed).split(':').slice(1).join(':');
  return (
    <article className={s.panel + ' gap-2 p-3'} {...dragProps}>
      <ReorderHeader reorder={reorder} title={habit.title} />
      <div className="flex items-start justify-between gap-2">
        <strong className="truncate text-base">{habit.title}</strong>
        {hasPending && (
          <span
            className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold tabular"
            style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
          >
            <bdi dir="ltr">+{formatNumber(habit.pending.qi)} Qi</bdi>
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xl font-bold tabular" style={{ color: 'var(--jade)' }}>
          <bdi dir="ltr">{days}</bdi> {days === 1 ? 'يوم' : 'أيام'}
        </span>
        <small className="tabular text-xs opacity-75">
          <bdi dir="ltr">{hms}</bdi>
        </small>
      </div>

      {next && <progress value={Math.max(0, elapsed / 86400)} max={next.day} />}

      {!reorder.active && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            aria-expanded={minimalOpen}
            onClick={() => setMinimalOpen((v) => !v)}
            className="w-full text-xs"
          >
            {minimalOpen ? 'إخفاء الإجراءات' : 'إجراءات سريعة'}
          </button>
        </div>
      )}

      {!reorder.active && minimalOpen && (
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            disabled={actions.disabled || !hasPending}
            onClick={() => actions.onClaim(habit.id)}
            className="text-xs"
          >
            استلام
          </button>
          <button className={s.primary + ' text-xs'} onClick={() => actions.onCrisis(habit.id)}>
            {habit.crisis ? 'متابعة الصدّ' : 'صدّ الهجمة'}
          </button>
          <button onClick={() => actions.onPenalty(habit.id)} className="text-xs">
            انتكاسة / انزلاق
          </button>
          <button onClick={() => actions.onAnalytics(habit.id)} className="text-xs">
            التحليلات
          </button>
        </div>
      )}
    </article>
  );
}
