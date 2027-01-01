import { useEffect, useState } from 'react';
import type { HabitCard } from '@/domain/vault/contracts';
import type { Ready } from '@/client/vault/volatile-store';
import type { Result } from '@/client/vault/transport';
import { countdown, useClock } from '@/client/vault/time';
import { useOccurrence, Vector } from './Fields';
import s from './vault.module.css';

type Props = { session: Ready; habit: HabitCard; back: () => void };

export function CrisisScreen({ session, habit, back }: Props) {
  const { lease, disabled, write } = session;
  const now = useClock(lease);
  const { crisis, rules } = habit;
  const allowance = session.allowances[habit.id];
  const [breathing, setBreathing] = useState(true);
  const [attest, setAttest] = useState(false);
  const [result, setResult] = useState<Result<'finish'>>();
  const { field, selected } = useOccurrence(habit, now, true);
  const dueAt = crisis?.dueAt;
  const remaining = dueAt ? Math.max(0, Math.ceil((Date.parse(dueAt) - now) / 1000)) : 0;

  useEffect(() => {
    if (!dueAt) return;
    lease.showCrisis(dueAt);
    return () => lease.showCrisis(null);
  }, [lease, dueAt]);

  async function complete(op: 'finish' | 'cancelTimer' | 'resisted') {
    const receipt = op === 'resisted'
      ? selected && attest && await write({ op, habitId: habit.id, occurredAt: selected.occurredAt, attest: true })
      : crisis && await write({ op, crisisId: crisis.id });
    if (receipt) {
      setResult(receipt);
      setAttest(false);
      if (op === 'cancelTimer') back();
    }
  }

  return <section className={s.stack}>
    <div className={s.row}><button onClick={back}>العودة</button><h2>حالة ضعف حرجة — صدّ الهجمة</h2></div>
    <div className={s.panel}>
      <h3>{habit.title}</h3>
      <p>ابتعد قليلًا عن المثير. خذ شهيقًا هادئًا ودع الزفير يطول برفق.</p>
      <ul className="space-y-2 text-lg font-bold text-(--jade)">
        {habit.reasons.map((text, i) => <li key={i}>{text}</li>)}
      </ul>
      {crisis ? <>
        <bdi className={s.timer + ' text-center'} dir="ltr">{countdown(remaining)}</bdi>
        {breathing && <div aria-hidden="true" className={s.breath} />}
        <button aria-pressed={breathing} onClick={() => setBreathing(!breathing)}>
          {breathing ? 'إيقاف' : 'عرض'} دليل التنفس
        </button>
        <button className={s.primary} disabled={disabled || remaining > 0}
          onClick={() => complete('finish')}>أتممت الصمود</button>
        <button disabled={disabled} onClick={() => complete('cancelTimer')}>إلغاء المؤقت</button>
        <small>الإلغاء بلا عقوبة. يظل المؤقت قائمًا عند الإخفاء.</small>
      </> : <button className={s.primary} disabled={disabled} onClick={async () => {
        if (await write({ op: 'start', habitId: habit.id })) setResult(undefined);
      }}>بدء المؤقت · {rules.timer_minutes} دقيقة</button>}
    </div>
    <div className={s.notice} role="status">
      الحد الأسبوعي للمكافآت {rules.crisis_limit}. يمكنك الاستمرار في الصمود بعد بلوغه.
      {allowance !== undefined && <p>المتبقي لهذا الأسبوع حسب آخر تأكيد{' '}
        <bdi dir="ltr">{allowance}/{rules.crisis_limit}</bdi>
        {allowance === 0 && ' · يتجدّد الحد يوم الإثنين بتوقيت الختم.'}
      </p>}
      {result && <>
        {result.credited ? <>أضيفت {result.heart} نقاط للقلب<Vector value={result.paid} /></> :
          <p>ثباتك محفوظ في السجل دون مكافأة إضافية.</p>}
      </>}
    </div>
    <details className={s.panel}>
      <summary>تثبيت هجمة عدّت بالفعل</summary>
      <p>يمكنك تسجيل ما تجاوزته أثناء انقطاع الاتصال خلال الأيام السبعة الأخيرة.</p>
      {field}
      <label><input type="checkbox" checked={attest} onChange={e => setAttest(e.target.checked)} />
        أشهد أنني صمدت في هذه الهجمة ولم أسجّلها من قبل.</label>
      <button disabled={!attest || !selected || disabled} onClick={() => complete('resisted')}>تأكيد الصمود</button>
    </details>
  </section>;
}
