import { useCallback, useEffect, useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { Result } from '@/client/vault/transport';
import type { HabitCard } from '@/domain/vault/contracts';
import { localTime } from '@/client/vault/time';
import { HabitSelect, moods, Stamp, triggers, Vector } from './Fields';
import { AbstinenceStats } from './AbstinenceStats';
import { MonthCalendar } from './MonthCalendar';
import { RewardCurve } from './RewardCurve';
import s from './vault.module.css';

type Page = Result<'history'>;
const kinds = { near: 'انزلاق', relapse: 'انتكاسة', resist: 'صدّ هجمة', offline_resist: 'صمود سابق',
  salve: 'بلسم', redemption: 'تعافٍ' };

function Events({ events, zone }: { events: Page['events']; zone: string }) {
  return <ol className={s.stack}>{events.map(e => <li key={e.id} className={s.line}>
    <div className={s.row}><strong>{kinds[e.kind]}</strong><Stamp at={e.occurredAt} zone={zone} /></div>
    {e.trigger && <span>{triggers[e.trigger]} </span>}
    {e.mood && <span>{moods[e.mood]}</span>}
    {e.note && <p>{e.note}</p>}
    {e.delta && <Vector value={e.delta} />}
  </li>)}</ol>;
}

function History({ session, habit }: { session: Ready; habit: HabitCard }) {
  const { read } = session;
  const { id, zone } = habit;
  const [month, setMonth] = useState(() => localTime(session.lease.now(), zone).slice(0, 7));
  const [calendar, setCalendar] = useState<Result<'month'>>();
  const [day, select] = useState('');
  const [dayState, setDayState] = useState<{ day: string; events: Page['events'] } | null>(null);
  const [page, setPage] = useState<Page>();
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    let stale = false;
    const handle = setTimeout(async () => {
      const result = await read({ op: 'month', habitId: id, month });
      if (!stale) setCalendar(result);
    }, 0);
    return () => { stale = true; clearTimeout(handle); };
  }, [id, month, read, session.snapshot]);

  const loadMore = useCallback(async (cursor?: string) => {
    setFetching(true);
    const chunk = await read({ op: 'history', habitId: id, cursor, includeBuckets: false, limit: 50 });
    if (chunk) setPage(prev => !cursor || !prev ? chunk : {
      events: prev.events.concat(chunk.events), runs: prev.runs.concat(chunk.runs),
      buckets: [], nextCursor: chunk.nextCursor,
    });
    setFetching(false);
  }, [id, read]);

  useEffect(() => {
    const timer = setTimeout(() => void loadMore(), 0);
    return () => clearTimeout(timer);
  }, [loadMore]);

  useEffect(() => {
    if (!day) return;
    let stale = false;
    const handle = setTimeout(async () => {
      const result = await read({ op: 'history', habitId: id, day, includeBuckets: false, limit: 50 });
      if (!stale && result) setDayState({ day, events: result.events });
    }, 0);
    return () => { stale = true; clearTimeout(handle); };
  }, [day, id, read, session.snapshot]);

  const sameDay = dayState?.day === day ? dayState.events : [];
  const dayLoading = !!day && dayState?.day !== day;
  const cursor = page?.nextCursor;

  const counts = new Map<string, number>();
  for (const e of page?.events ?? []) {
    if (e.trigger) counts.set(triggers[e.trigger], (counts.get(triggers[e.trigger]) ?? 0) + 1);
  }

  return <>
    {calendar && <>
      <AbstinenceStats habit={calendar.stats} lease={session.lease} month={month} />
      <MonthCalendar month={month} days={calendar.days} day={day} select={select}
        change={value => { setCalendar(undefined); select(''); setMonth(value); }} />
      {day && <section className={s.panel}>
        <div className={s.row}><h3>أحداث <bdi dir="ltr">{day}</bdi></h3>
          <button onClick={() => select('')}>إغلاق التفاصيل</button></div>
        <Events events={sameDay} zone={zone} />
        {dayLoading ? <p>جارٍ استكمال أحداث اليوم…</p> :
          !sameDay.length && <p>لا أحداث في هذا اليوم.</p>}
      </section>}
    </>}
    <RewardCurve rules={habit.rules} currentDay={Math.floor(
      ((habit.archivedAt ? Date.parse(habit.archivedAt) : session.lease.now()) - Date.parse(habit.streakStartedAt)) / 86400000
    )} />
    <section className={s.panel}>
      <h2>تكرار المثيرات {cursor && 'في الصفحات المحمّلة'}</h2>
      {counts.size ? <div className={s.row}>{[...counts].sort((a,b) => b[1] - a[1]).map(([name, n]) =>
        <span key={name}>{name} · {n}</span>)}</div> : <p>لا مثيرات مسجّلة هنا.</p>}
      <h3>الفترات السابقة</h3>
      {page?.runs.filter(run => run.end).map(run => <div className={s.row} key={run.id}>
        <Stamp at={run.start} zone={zone} /> إلى <Stamp at={run.end!} zone={zone} />
      </div>)}
      <h3>الأحداث من الأحدث إلى الأقدم</h3>
      {page && <Events events={page.events} zone={zone} />}
      {page && !page.events.length && <p>لا أحداث مسجّلة هنا.</p>}
      {cursor && <button disabled={fetching || session.offline} onClick={() => loadMore(cursor)}>
        {fetching ? 'جارٍ التحميل…' : 'تحميل المزيد'}
      </button>}
    </section>
  </>;
}

export function PrivateHistory({ session }: { session: Ready }) {
  const habits = session.snapshot.habits;
  const habit = habits.find(h => h.id === session.selectedHabitId) ?? habits[0];
  if (!habit) return <p>سيظهر سجلك هنا بعد إضافة أول ختم.</p>;
  return <>
    <HabitSelect habits={habits} current={habit} select={session.selectHabit} />
    <History key={habit.id + session.snapshot.serverNow} habit={habit} session={session} />
  </>;
}
