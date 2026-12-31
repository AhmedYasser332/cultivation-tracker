import { useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { HabitCard } from '@/domain/vault/contracts';
import { HabitDraftSchema, HabitRulesSchema, severityPreset, type HabitDraft, type HabitRules } from '@/domain/vault/rules';
import { HabitSelect, Stamp } from './Fields';
import { RuleEditor } from './RuleEditor';
import { MilestoneRows } from './MilestoneRows';
import { ReasonsEditor } from './ReasonsEditor';
import { RewardCurve } from './RewardCurve';
import { PrivateBackup } from './PrivateBackup';
import s from './vault.module.css';

function Editor({ session, habit, saved }: { session: Ready; habit?: HabitCard; saved: (id: string) => void }) {
  const [draft, setDraft] = useState<HabitDraft>(() => habit
    ? { title: habit.title, reasons: habit.reasons, rules: habit.rules }
    : { title: '', reasons: [], rules: severityPreset('heavy') });
  const [archive, confirm] = useState(false);
  const update = (rules: HabitRules) => setDraft({ ...draft, rules });
  const sorted = { ...draft.rules, milestones: [...draft.rules.milestones].sort((a,b) => a.day - b.day) };
  const rules = HabitRulesSchema.safeParse(sorted).data;
  const value = HabitDraftSchema.safeParse({ ...draft, rules: sorted }).data;
  const { disabled, write } = session;
  async function save() {
    if (!value) return;
    const result = await write(habit ? { op: 'edit', habitId: habit.id, expectedRev: habit.revision, value }
      : { op: 'create', value });
    if (result) saved(result.target);
  }

  return <fieldset disabled={session.busy} className={s.stack}>
    <label>اسم الختم
      <input autoComplete="off" required maxLength={100} value={draft.title}
        onChange={e => setDraft({ ...draft, title: e.target.value })} />
    </label>
    <ReasonsEditor reasons={draft.reasons} update={reasons => setDraft({ ...draft, reasons })} />
    <RuleEditor rules={draft.rules} scaling={session.snapshot.scaling} update={update} />
    {rules && <RewardCurve rules={rules} original={habit?.rules} scaling={session.snapshot.scaling} />}
    <MilestoneRows rules={draft.rules} scaling={session.snapshot.scaling} update={update} />
    {!value && <p>أكمل الاسم والأسباب المضافة، وراجع القيم وأيام الأهداف قبل الحفظ.</p>}
    {habit && session.snapshot.pending.some(p => p.target === habit.id) &&
      <p className={s.notice}>سيحلّ الحفظ محل التعديل المؤجّل لهذا الختم.</p>}
    <button className={s.primary} disabled={disabled || !value} onClick={save}>حفظ الختم</button>
    {habit && (archive ? <div className={s.row}>
      <p>ستنتهي الفترة الحالية ويتوقف المؤقت. سيبقى السجل متاحًا.</p>
      <button disabled={disabled} onClick={async () => {
        if (await write({ op: 'archive', habitId: habit.id, expectedRev: habit.revision })) session.selectHabit(null);
      }}>تأكيد الأرشفة</button>
      <button onClick={() => confirm(false)}>تراجع</button>
    </div> : <button disabled={disabled} onClick={() => confirm(true)}>أرشفة الختم</button>)}
  </fieldset>;
}

export function SealSettings({ session }: { session: Ready }) {
  const [creating, create] = useState(false);
  const { snapshot, selectedHabitId, selectHabit, write, disabled } = session;
  const { covenant, whisper, revision, pending } = snapshot;
  const active = snapshot.habits.filter(h => !h.archivedAt);
  const current = creating ? undefined : active.find(h => h.id === selectedHabitId) ?? active[0];
  function select(id: string) {
    selectHabit(id);
    create(false);
  }
  return <>
    <section className={s.panel}>
      <h2>العهد والتذكير</h2>
      <label><input type="checkbox" checked={covenant} disabled={disabled}
        onChange={e => write({ op: 'preferences', expectedRev: revision, covenant: e.target.checked, whisper })} />
        قفل العهد 24 ساعة</label>
      <small>يؤجّل إلغاء القفل والتعديلات التي تجعل الصمود أسهل أو ترفع المكافآت.</small>
      <label><input type="checkbox" checked={whisper} disabled={disabled}
        onChange={e => write({ op: 'preferences', expectedRev: revision, covenant, whisper: e.target.checked })} />
        همسة التذكير الهادئة</label>
      {!!pending.length && <h3>تعديلات في الانتظار</h3>}
      {pending.map(p => {
        const habit = active.find(h => h.id === p.target);
        const expectedRev = p.target === 'covenant' ? revision : habit?.revision;
        const zone = habit?.zone ?? active[0]?.zone ?? 'UTC';
        return <div key={p.target} className={s.row}>
          {habit?.title ?? 'قفل العهد'} · <Stamp at={p.dueAt} zone={zone} /> <bdi dir="ltr">{zone}</bdi>
          <button disabled={disabled || !expectedRev} onClick={() => expectedRev &&
            write({ op: 'cancel', target: p.target, expectedRev })}>إلغاء التعديل</button>
        </div>;
      })}
    </section>
    <div className={s.row}>
      {!!active.length && <HabitSelect habits={active} current={current} select={select} />}
      <button disabled={!current} onClick={() => create(true)}>إضافة ختم جديد</button>
    </div>
    <Editor key={current ? current.id + current.revision : 'new'} session={session} habit={current} saved={select} />
    <PrivateBackup session={session} />
  </>;
}
