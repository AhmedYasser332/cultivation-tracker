import { useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import { resources } from '@/domain/vault/rules';
import { ClaimTray, useClaim } from './ClaimTray';
import { HabitTimer } from './HabitTimer';
import { CrisisScreen } from './CrisisScreen';
import { PenaltySheet } from './PenaltySheet';
import s from './vault.module.css';

export function LiveSeals({ session }: { session: Ready }) {
  const [screen, setScreen] = useState<'crisis' | 'penalty' | null>(null);
  const { snapshot, selectHabit, setTab, selectedHabitId } = session;
  const active = snapshot.habits.filter(h => !h.archivedAt);
  const current = active.find(h => h.id === selectedHabitId);
  const claim = useClaim(session);
  if (screen && current) {
    const Screen = screen === 'crisis' ? CrisisScreen : PenaltySheet;
    return <Screen session={session} habit={current} back={() => setScreen(null)} />;
  }
  return <>
    {snapshot.habits.length > 0 && <ClaimTray session={session} claim={claim} />}
    {!active.length && <section className={s.panel}>
      <h2>ابدأ بخطوة صغيرة</h2>
      <p>اختر ما تريد تركه، ودوّن لنفسك سببًا للثبات. يمكنك ضبط الأهداف قبل البدء.</p>
      <button className={s.primary} onClick={() => { selectHabit(null); setTab('settings'); }}>
        إضافة {snapshot.habits.length ? 'ختم جديد' : 'أول ختم'}
      </button>
    </section>}
    {active.map(h => <article className={s.panel} key={h.id}>
      <h2>{h.title}</h2>
      <HabitTimer habit={h} lease={session.lease} scaling={snapshot.scaling} />
      <div className={s.row}>
        <button disabled={session.disabled || !resources.some(k => h.pending[k] > 0)}
          onClick={() => claim.submit(h.id)}>أشهد بالصمود — استلام</button>
        <button className={s.primary} onClick={() => { selectHabit(h.id); setScreen('crisis'); }}>
          {h.crisis ? 'متابعة صدّ الهجمة' : 'صدّ الهجمة'}
        </button>
        <button onClick={() => { selectHabit(h.id); setScreen('penalty'); }}>انتكاسة / انزلاق</button>
        <button onClick={() => { selectHabit(h.id); setTab('analytics'); }}>التحليلات</button>
      </div>
      {!!h.reasons.length && <details className={s.line}>
        <summary>لماذا اخترت الثبات؟</summary>
        <ul>{h.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>
      </details>}
    </article>)}
  </>;
}
