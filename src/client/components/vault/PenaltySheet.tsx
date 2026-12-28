import { useEffect, useMemo, useState } from 'react';
import { PenaltySchema, type HabitCard, type Penalty, type Preview } from '@/domain/vault/contracts';
import type { PreviewChanged } from '@/client/vault/transport';
import type { Ready } from '@/client/vault/volatile-store';
import { duration, useClock } from '@/client/vault/time';
import { resources } from '@/domain/vault/rules';
import { moods, Stamp, triggers, useOccurrence, Vector } from './Fields';
import s from './vault.module.css';

type Props = { session: Ready; habit: HabitCard; back: () => void };

function Consequences({ preview: p, habit }: { preview: Preview; habit: HabitCard }) {
  // The server's gross void includes both outstanding and already settled buckets.
  const pending = { ...p.voided };
  for (const k of resources) pending[k] += p.reversal[k] - p.carry[k] - p.reopened[k];
  const labels = {
    configured: 'الخسارة المحددة', scaled: 'بعد تطبيق النسبة', loss: 'الخصم الفعلي',
    reversal: 'استرداد ما صُرف بغير استحقاق', reopened: 'تسويات أعيد فتحها',
    carry: 'مبالغ مرحّلة جديدة', voided: 'إجمالي الدفعات الملغاة بما فيها المعلّقة',
  } as const;
  return <div className={s.panel}>
    <h3>الأثر على رصيدك</h3>
    {(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
      <div key={key}>{labels[key]}<Vector value={p[key]} /></div>)}
    <div>منها دفعات معلّقة لم تُستلم<Vector value={pending} /></div>
    <p>حد حماية المرتبة <bdi dir="ltr">{p.floorQi} Qi</bdi>. لن ينخفض ترتيبك.</p>
    <p>بعد التسوية <bdi dir="ltr">{p.afterQi} Qi</bdi> و<bdi dir="ltr">{p.afterStones}</bdi> حجر.</p>
    {p.afterStones < 0 && <strong className="text-(--crimson-text)">سيكون رصيد الأحجار سالبًا.</strong>}
    <p>إجهاد قلب الداو {p.wound} نقطة {p.expiresAt && <>حتى <Stamp at={p.expiresAt} zone={habit.zone} /></>}</p>
    {p.questUntil && <p>مهمة التعافي من <Stamp at={p.newStart} zone={habit.zone} /> حتى <Stamp at={p.questUntil} zone={habit.zone} />.
      الإعداد الحالي يتطلب {habit.rules.quest_minutes} دقيقة من التركيز الثقيل المتصل في جلسة مكتملة.</p>}
  </div>;
}

type Review = { value: Penalty; preview: Preview; revision: number; changed: boolean };
export function PenaltySheet({ session, habit, back }: Props) {
  const { read, write, disabled, offline, lease } = session;
  const now = useClock(lease);
  const { field, selected } = useOccurrence(habit, now);
  const [near, setNear] = useState(false);
  const [percent, setPercent] = useState(habit.rules.near_default);
  const [wound, setWound] = useState(habit.rules.near_wound);
  const [trigger, setTrigger] = useState<Penalty['trigger']>('other');
  const [mood, setMood] = useState<Penalty['mood']>('other');
  const [note, setNote] = useState('');
  const [review, setReview] = useState<Review>();
  const [attempt, retry] = useState(0);
  const [applied, setApplied] = useState<Preview>();
  const occurredAt = selected?.occurredAt, offsetMinutes = selected?.offsetMinutes;
  const value = useMemo(() => PenaltySchema.safeParse({
    habitId: habit.id, expectedRev: habit.revision, occurredAt, offsetMinutes, trigger, mood, note,
    ...(near ? { kind: 'near', percent, wound } : { kind: 'relapse' }),
  }).data, [habit.id, habit.revision, occurredAt, offsetMinutes, trigger, mood, note, near, percent, wound]);

  useEffect(() => {
    if (!value || offline || applied) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const preview = await read({ op: 'preview', value }, error => {
        if (!stale) setReview({ value, ...error.replacement, changed: true });
      });
      if (!stale && preview) setReview({ value, preview, changed: false, revision: value.expectedRev });
    }, 450);
    return () => { stale = true; clearTimeout(timer); };
  }, [value, offline, applied, read, attempt]);

  async function confirm(review: Review) {
    const result = await write({
      op: 'penalty', value: { ...review.value, expectedRev: review.revision }, digest: review.preview.digest,
    }, (error: PreviewChanged) => setReview({ value: review.value, ...error.replacement, changed: true }));
    if (result) setApplied(result.applied);
  }

  if (applied) return <section className={s.panel}>
    <h2>سُجّلت اللحظة وبقي تقدّمك السابق محفوظًا</h2>
    <p>أفضل فترة <bdi dir="ltr">{duration(habit.bestSeconds)}</bdi></p>
    <p>الوقت الصافي هذا الشهر <bdi dir="ltr">{duration(habit.monthCleanSeconds)}</bdi></p>
    <p>خذ استراحة قصيرة، ثم اختر خطوة واحدة تبعدك عن المثير.</p>
    <Consequences preview={applied} habit={habit} />
    <button onClick={back}>العودة للأختام</button>
  </section>;

  return <section className={s.stack}>
    <div className={s.row}><button onClick={back}>العودة</button><h2>{habit.title}</h2></div>
    <fieldset className={s.panel} disabled={session.busy}>
      <div className={s.row}>
        <button aria-pressed={!near} onClick={() => setNear(false)}>انتكاسة كاملة</button>
        <button aria-pressed={near} onClick={() => setNear(true)}>إنذار انزلاق (دون كسر الستريك)</button>
      </div>
      {near && <>
        <div className={s.row}>
          {[15, 25, 50, 75].map(p => <button key={p} aria-pressed={percent === p}
            onClick={() => setPercent(p)}><bdi dir="ltr">{p}%</bdi></button>)}
        </div>
        <label>نسبة مخصصة <bdi dir="ltr">1–100%</bdi>
          <input dir="ltr" type="number" autoComplete="off" min={1} max={100} value={percent || ''}
            onChange={e => setPercent(Number(e.target.value))} />
        </label>
        <label><input type="checkbox" checked={wound} onChange={e => setWound(e.target.checked)} />تطبيق إجهاد القلب</label>
      </>}
      {field}
      <h3>المثير</h3>
      <div className={s.row}>{(Object.keys(triggers) as Penalty['trigger'][]).map(key =>
        <button key={key} aria-pressed={key === trigger} onClick={() => setTrigger(key)}>{triggers[key]}</button>)}</div>
      <h3>الحالة النفسية</h3>
      <div className={s.row}>{(Object.keys(moods) as Penalty['mood'][]).map(key =>
        <button key={key} aria-pressed={key === mood} onClick={() => setMood(key)}>{moods[key]}</button>)}</div>
      <label>ملاحظة خاصة (اختيارية)
        <textarea autoComplete="off" maxLength={2000} value={note}
          onChange={e => setNote(e.target.value.replace(/[\p{Cc}\p{Cf}]/gu, ' '))} />
      </label>
    </fieldset>
    {value && review?.value === value && !offline ? <>
      {review.changed && <p role="alert" className={s.notice}>تغيّرت المعاينة. راجع الأرقام الجديدة قبل التأكيد مجددًا.</p>}
      <Consequences preview={review.preview} habit={habit} />
      <button disabled={disabled} className={s.primary} onClick={() => confirm(review)}>راجعت الأثر وأؤكد التسجيل</button>
    </> : <p>{value ? 'بانتظار معاينة مؤكدة من الخادم.' : 'راجع الوقت والنسبة لإظهار المعاينة.'}</p>}
    {value && !offline && session.notice && <button onClick={() => {
      session.notify('');
      setReview(undefined);
      retry(n => n + 1);
    }}>إعادة المعاينة</button>}
  </section>;
}
