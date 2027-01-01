import { completedDays, dailyRewardAtDay, dayMultiplier, type VaultScalingContext } from '@/domain/vault/curve';
import type { HabitCard } from '@/domain/vault/contracts';
import type { Lease } from '@/client/vault/lease';
import { SealDuration } from './SealDuration';
import { useClock } from '@/client/vault/time';
import { Vector } from './Fields';
import s from './vault.module.css';

export function HabitTimer({
  habit,
  lease,
  scaling,
}: {
  habit: HabitCard;
  lease: Lease;
  scaling?: VaultScalingContext;
}) {
  const now = useClock(lease);
  const { streakStartedAt, rules } = habit;
  const elapsed = (now - Date.parse(streakStartedAt)) / 1000;
  const days = completedDays(streakStartedAt, now);
  const next = rules.milestones.find((m) => m.day > days);
  const day = days + 1;
  const isScaled = rules.qi_unit === 'bp';

  return (
    <>
      <div className={s.row}>
        <SealDuration seconds={elapsed} mode="cards" />
        {isScaled && scaling && (
          <small className="ms-auto rounded-md border px-2 py-0.5 text-xs">
            متدرّج · المرتبة <bdi dir="ltr">#{scaling.rank}</bdi> (<bdi dir="ltr">{(rules.daily.qi / 100).toFixed(2)}%</bdi>)
          </small>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          عائد اليوم <bdi dir="ltr">{day}</bdi> عند اكتماله{' '}
          <bdi dir="ltr">×{dayMultiplier(day, rules.growth_rate, rules.cap_mult).toFixed(2)}</bdi>
          <Vector value={dailyRewardAtDay(day, rules, scaling)} />
        </div>
        <div>
          بانتظار الاستلام
          <Vector value={habit.pending} />
        </div>
      </div>
      {days > 0 && (
        <small>
          مضاعف آخر يوم مكتمل وفق القواعد الحالية{' '}
          <bdi dir="ltr">×{dayMultiplier(days, rules.growth_rate, rules.cap_mult).toFixed(2)}</bdi>
        </small>
      )}
      {next && (
        <label>
          الهدف التالي في اليوم <bdi dir="ltr">{next.day}</bdi> · <bdi dir="ltr">{days}/{next.day}</bdi>
          <progress value={Math.max(0, elapsed / 86400)} max={next.day} />
        </label>
      )}
    </>
  );
}
