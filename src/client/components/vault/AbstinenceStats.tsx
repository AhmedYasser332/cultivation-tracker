import type { HabitCard } from '@/domain/vault/contracts';
import type { Lease } from '@/client/vault/lease';
import { duration, useClock } from '@/client/vault/time';
import s from './vault.module.css';

export function AbstinenceStats({ habit, lease, month }: { habit: HabitCard; lease: Lease; month: string }) {
  const now = useClock(lease);
  const live = habit.archivedAt ? null : (now - Date.parse(habit.streakStartedAt)) / 1000;
  const savings = habit.rules.savings;
  const stats = [
    ['الفترة الحالية', live === null ? '—' : duration(live)],
    ['أفضل فترة', duration(Math.max(habit.bestSeconds, live ?? 0))],
    ['متوسط الفترات المكتملة', habit.averageSeconds === null ? '—' : duration(habit.averageSeconds)],
    ['الوقت الصافي في الشهر', duration(habit.monthCleanSeconds)],
    ['نسبة الأيام الخالية من الانتكاس', habit.cleanRate === null ? '—' : habit.cleanRate.toFixed(2) + '%'],
  ];
  if (habit.savedMinor !== null && savings) {
    const money = new Intl.NumberFormat('en', { style: 'currency', currency: savings.currency, currencyDisplay: 'code' });
    const digits = money.resolvedOptions().maximumFractionDigits ?? 2;
    stats.push(['المال الموفّر', money.format(habit.savedMinor / 10 ** digits)]);
  }
  if (habit.savedMinutes !== null) stats.push(['الدقائق الموفّرة', String(habit.savedMinutes)]);
  return <section className={s.panel}>
    <h2>ملخّص الصمود · <bdi dir="ltr">{month}</bdi></h2>
    <dl className={s.grid}>{stats.map(([title, value]) => <div key={title}>
      <dt>{title}</dt><dd className="font-bold text-(--jade)"><bdi dir="ltr">{value}</bdi></dd>
    </div>)}</dl>
    <small>المدد بالأيام والساعات والدقائق والثواني. النسبة من إجمالي الوقت المتتبّع على أيام محلية بلا انتكاسة، بما فيها أيام الصدّ والانزلاق.</small>
  </section>;
}
