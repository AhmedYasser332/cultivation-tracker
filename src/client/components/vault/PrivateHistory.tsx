import { useEffect, useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { Result } from '@/client/vault/transport';
import type { HabitCard } from '@/domain/vault/contracts';
import { localTime } from '@/client/vault/time';
import { moods, Stamp, triggers, Vector } from './Fields';
import { AbstinenceStats } from './AbstinenceStats';
import { EventManageModal } from './EventManageModal';
import { MonthCalendar } from './MonthCalendar';
import { RewardCurve } from './RewardCurve';
import { VaultDayLedger } from './VaultDayLedger';
import s from './vault.module.css';

type Page = Result<'history'>;
const kinds = {
  near: 'انزلاق',
  relapse: 'انتكاسة',
  resist: 'صدّ هجمة',
  offline_resist: 'صمود سابق',
  salve: 'بلسم',
  redemption: 'تعافٍ',
};

function DayEvents({
  events,
  habit,
  disabled,
  onManage,
}: {
  events: Page['events'];
  habit: HabitCard;
  disabled: boolean;
  onManage: (event: Page['events'][number], mode: 'edit' | 'delete') => void;
}) {
  const active = !habit.archivedAt;
  return (
    <ol className={s.stack}>
      {events.map((e) => {
        const canEdit = active && (e.kind === 'relapse' || e.kind === 'near' || e.kind === 'offline_resist');
        const canDelete = active && (e.kind === 'relapse' || e.kind === 'near' || e.kind === 'resist' || e.kind === 'offline_resist');
        return (
          <li key={e.id} className={s.line}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={s.row}>
                <strong>{kinds[e.kind]}</strong>
                <Stamp at={e.occurredAt} zone={habit.zone} />
              </div>
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button type="button" className="text-xs" disabled={disabled} onClick={() => onManage(e, 'edit')}>
                    تعديل
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    className="text-xs"
                    disabled={disabled}
                    style={{ color: 'var(--crimson-text)', borderColor: 'var(--crimson-border)' }}
                    onClick={() => onManage(e, 'delete')}
                  >
                    حذف
                  </button>
                )}
              </div>
            </div>
            {e.trigger && <span>{triggers[e.trigger]} </span>}
            {e.mood && <span>{moods[e.mood]}</span>}
            {e.note && <p>{e.note}</p>}
            {e.delta && <Vector value={e.delta} />}
          </li>
        );
      })}
    </ol>
  );
}

function SingleHabitAnalytics({ session, habit }: { session: Ready; habit: HabitCard }) {
  const { read } = session;
  const { id, zone } = habit;
  const month = session.view.month || localTime(session.lease.now(), zone).slice(0, 7);
  const setMonth = (month: string) => session.patchView({ month });
  const [calendar, setCalendar] = useState<Result<'month'>>();
  const day = session.view.day;
  const select = (day: string) => session.patchView({ day });
  const [dayState, setDayState] = useState<{ day: string; events: Page['events'] } | null>(null);
  const [manageTarget, setManageTarget] = useState<{ event: Page['events'][number]; mode: 'edit' | 'delete' } | null>(null);

  useEffect(() => {
    let stale = false;
    const handle = setTimeout(async () => {
      const result = await read({ op: 'month', habitId: id, month });
      if (!stale) setCalendar(result);
    }, 0);
    return () => {
      stale = true;
      clearTimeout(handle);
    };
  }, [id, month, read, session.mutationVersion]);

  useEffect(() => {
    if (!day) return;
    let stale = false;
    const handle = setTimeout(async () => {
      const result = await read({ op: 'history', habitId: id, day, includeBuckets: false, limit: 50 });
      if (!stale && result) setDayState({ day, events: result.events });
    }, 0);
    return () => {
      stale = true;
      clearTimeout(handle);
    };
  }, [day, id, read, session.mutationVersion]);

  const sameDay = dayState?.day === day ? dayState.events : [];
  const dayLoading = !!day && dayState?.day !== day;
  const completedDay = Math.floor(
    ((habit.archivedAt ? Date.parse(habit.archivedAt) : session.lease.now()) -
      Date.parse(habit.streakStartedAt)) /
      86400000
  );

  return (
    <>
      {calendar && (
        <>
          <AbstinenceStats habit={calendar.stats} lease={session.lease} month={month} />
          <MonthCalendar
            month={month}
            days={calendar.days}
            day={day}
            select={select}
            change={(value) => {
              setCalendar(undefined);
              select('');
              setMonth(value);
            }}
          />
          {day && (
            <section className={s.panel}>
              <div className={s.row}>
                <h3>
                  أحداث <bdi dir="ltr">{day}</bdi>
                </h3>
                <button onClick={() => select('')}>إغلاق التفاصيل</button>
              </div>
              <DayEvents
                events={sameDay}
                habit={habit}
                disabled={session.disabled}
                onManage={(ev, mode) => setManageTarget({ event: ev, mode })}
              />
              {dayLoading ? <p>جارٍ استكمال أحداث اليوم…</p> : !sameDay.length && <p>لا أحداث في هذا اليوم.</p>}
            </section>
          )}
          {manageTarget && (
            <EventManageModal
              session={session}
              event={manageTarget.event}
              habit={habit}
              hasNewerRelapse={
                manageTarget.event.kind === 'relapse' &&
                Date.parse(manageTarget.event.occurredAt) < Date.parse(habit.streakStartedAt)
              }
              initialMode={manageTarget.mode}
              onClose={() => setManageTarget(null)}
              onChanged={() => setDayState(null)}
            />
          )}
        </>
      )}
      <RewardCurve
        rules={habit.rules}
        currentDay={completedDay}
        scaling={session.snapshot.scaling}
      />
      <VaultDayLedger key={`ledger:${habit.id}`} session={session} habitId={habit.id} />
    </>
  );
}

export function PrivateHistory({ session }: { session: Ready }) {
  const habits = session.snapshot.habits;
  const scopeAll = session.view.scopeAll ?? habits.length > 1;
  const setScopeAll = (scopeAll: boolean) => session.patchView({ scopeAll });
  if (!habits.length) return <p>سيظهر سجلك هنا بعد إضافة أول ختم.</p>;

  const habit = habits.find((h) => h.id === session.selectedHabitId) ?? habits[0]!;

  return (
    <>
      <section className={s.panel}>
        <label>
          نطاق السجل والتحليلات
          <select
            autoComplete="off"
            value={scopeAll ? '__ALL__' : habit.id}
            onChange={(e) => {
              if (e.target.value === '__ALL__') {
                setScopeAll(true);
              } else {
                setScopeAll(false);
                session.selectHabit(e.target.value);
              }
            }}
          >
            <option value="__ALL__">كل الأختام معاً ({habits.length})</option>
            {habits.map((h) => (
              <option key={h.id} value={h.id}>
                {h.title}
                {h.archivedAt ? ' (مؤرشف)' : ''}
              </option>
            ))}
          </select>
        </label>
      </section>

      {scopeAll ? (
        <VaultDayLedger key="ledger:all" session={session} habitId={null} />
      ) : (
        <SingleHabitAnalytics
          key={habit.id}
          session={session}
          habit={habit}
        />
      )}
    </>
  );
}
