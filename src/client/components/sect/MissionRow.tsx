'use client';

import type { SectMissionEvaluation } from '@/domain/sect';
import { IconCheck } from '../icons';
import { useSectClaims } from '@/client/hooks/use-sect-claims';
import { useCultivationData } from '@/client/store/cultivation-provider';

const labels = {
  expired: 'انتهت مدة المهمة',
  queued: 'في الانتظار',
  sending: 'جارٍ الاستلام...',
  retrying: 'إعادة المحاولة...',
  acknowledged: 'تم الاستلام',
  failed: 'تعذر التأكيد — أعد المحاولة',
  uncertain: 'تعذر التأكيد — أعد المحاولة',
};

export function MissionRow({ mission: m }: { mission: SectMissionEvaluation }) {
  const queue = useSectClaims(m.claimKey);
  const { isOffline } = useCultivationData();
  const phase = queue.get(m.claimKey)?.phase;
  const claimed = m.claimed || phase === 'acknowledged';
  const pct = Math.min(100, Math.round((m.currentValue / Math.max(1, m.targetValue)) * 100));
  return (
    <div
      className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
      style={{
        background: claimed ? 'var(--surface)' : 'var(--surface-lift)',
        borderColor: m.completed && !claimed ? 'var(--jade-border)' : 'var(--hairline)',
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

      <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 pt-2" style={{ borderTop: '1px solid var(--hairline)' }}>
        <div className="tabular flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {m.rewards.essence > 0 ? (
            <span style={{ color: 'var(--jade)' }}><bdi dir="ltr">+{m.rewards.essence} جوهر</bdi></span>
          ) : null}
          {m.rewards.contribution > 0 ? (
            <span style={{ color: 'var(--ink-soft)' }}><bdi dir="ltr">+{m.rewards.contribution} مساهمة</bdi></span>
          ) : null}
          {m.rewards.qi > 0 ? (
            <span style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">+{m.rewards.qi} Qi</bdi>
            </span>
          ) : null}
          {m.rewards.stones > 0 ? (
            <span style={{ color: 'var(--gold)' }}><bdi dir="ltr">+{m.rewards.stones} حجر</bdi></span>
          ) : null}
        </div>

        {claimed ? (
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
            disabled={isOffline || !queue.canEnqueue(m)}
            onClick={() => queue.enqueueClaim(m)}
            className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {phase ? labels[phase] : !m.completed ? 'قيد الإنجاز' : isOffline ? 'دون اتصال' : 'استلام المكافأة'}
          </button>
        )}
      </div>
    </div>
  );
}
