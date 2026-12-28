import type { Result } from '@/client/vault/transport';
import s from './vault.module.css';

type Props = {
  month: string; days: Result<'month'>['days']; day: string;
  select: (date: string) => void; change: (month: string) => void;
};

const states = {
  relapse: ['انتكاسة', 'M2 2L10 10M2 10L10 2'], near: ['انزلاق', 'M6 1L11 10H1Z'],
  resisted: ['صدّ', 'M1 6L5 10L11 2'], clean: ['صافي', 'M1 6a5 5 0 1 1 10 0a5 5 0 1 1 -10 0'],
  blank: ['خارج التتبّع', ''], future: ['لاحق', ''],
} as const;

function Shape({ state }: { state: keyof typeof states }) {
  return <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="mx-auto">
    <path d={states[state][1]} stroke="currentColor" strokeWidth={1.6} fill="none" />
  </svg>;
}

export function MonthCalendar({ month, days, day, select, change }: Props) {
  function shift(n: number) {
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + n);
    change(date.toISOString().slice(0, 7));
  }
  return <section className={s.stack + ' mx-auto w-full max-w-xl'}>
    <div className={s.row + ' justify-between'}>
      <button onClick={() => shift(-1)} disabled={month === '0001-01'}>السابق</button>
      <h3><bdi dir="ltr">{month}</bdi></h3>
      <button onClick={() => shift(1)} disabled={month === '9999-12'}>التالي</button>
    </div>
    <div className={s.days}>
      {['أحد','إثن','ثلا','أرب','خمي','جمع','سبت'].map(label => <small key={label}>{label}</small>)}
      {days.map(({ date, state, provisional }) =>
        <button key={date} data-state={state} data-today={provisional} aria-pressed={day === date}
          disabled={state === 'blank' || state === 'future'}
          aria-label={[date, states[state][0], provisional ? 'اليوم، غير مكتمل' : ''].join(' ')}
          onClick={() => select(date)}>
          {date.startsWith(month) && Number(date.slice(-2))}
          <Shape state={state} />
        </button>)}
    </div>
    <div className={s.row}>
      {(['relapse','near','resisted','clean'] as const).map(state =>
        <span key={state} className={s.row}><Shape state={state} />{states[state][0]}</span>)}
      <small>الإطار الذهبي لليوم الجاري</small>
    </div>
  </section>;
}
