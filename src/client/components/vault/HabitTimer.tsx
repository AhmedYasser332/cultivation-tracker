import { completedDays, dailyRewardAtDay, dayMultiplier } from '@/domain/vault/curve';
import type { HabitCard } from '@/domain/vault/contracts';
import type { Lease } from '@/client/vault/lease';
import { duration, useClock } from '@/client/vault/time';
import { Vector } from './Fields';
import s from './vault.module.css';

export function HabitTimer({ habit, lease }: { habit: HabitCard; lease: Lease }) {
  const now = useClock(lease);
  const { streakStartedAt, rules } = habit;
  const elapsed = (now - Date.parse(streakStartedAt)) / 1000;
  const days = completedDays(streakStartedAt, now);
  const next = rules.milestones.find(m => m.day > days);
  const day = days + 1;
  return <>
    <div className={s.row}>
      <bdi className={s.timer} dir="ltr">{duration(elapsed)}</bdi>
      <small>أيام : ساعات : دقائق : ثواني</small>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        عائد اليوم {day} عند اكتماله <bdi dir="ltr">×{dayMultiplier(day, rules.growth_rate, rules.cap_mult).toFixed(2)}</bdi>
        <Vector value={dailyRewardAtDay(day, rules)} />
      </div>
      <div>بانتظار الاستلام<Vector value={habit.pending} /></div>
    </div>
    {days > 0 && <small>مضاعف آخر يوم مكتمل وفق القواعد الحالية{' '}
      <bdi dir="ltr">×{dayMultiplier(days, rules.growth_rate, rules.cap_mult).toFixed(2)}</bdi>
    </small>}
    {next && <label>الهدف التالي في اليوم {next.day} · <bdi dir="ltr">{days}/{next.day}</bdi>
      <progress value={Math.max(0, elapsed / 86400)} max={next.day} />
    </label>}
  </>;
}
