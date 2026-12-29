import { useState } from 'react';
import { instants, localTime } from '@/client/vault/time';
import { resources, type RewardVector } from '@/domain/vault/rules';
import type { HabitCard } from '@/domain/vault/contracts';
import s from './vault.module.css';

export const units = { qi: 'تشي', stones: 'أحجار', essence: 'جوهر', contribution: 'مساهمة' };
export const triggers = { late: 'سهر', bored: 'ملل', stress: 'توتر', alone: 'وحدة', scroll: 'تصفح عشوائي', study: 'ضغط دراسة', other: 'أخرى' };
export const moods = { calm: 'هادئ', tired: 'مرهق', anxious: 'قلق', sad: 'حزين', angry: 'غاضب', other: 'أخرى' };

export function Vector({ value }: { value: RewardVector }) {
  return <div className={s.vector}>{resources.map(key => <span key={key}>
    <bdi dir="ltr">{value[key]}</bdi> {units[key]}
  </span>)}</div>;
}

export function Stamp({ at, zone }: { at: string; zone: string }) {
  return <bdi dir="ltr">{localTime(Date.parse(at), zone).replace('T', ' ')}</bdi>;
}

export function useOccurrence(habit: HabitCard, now: number, retrospective = false) {
  const [local, setLocal] = useState(() => localTime(now, habit.zone));
  const [offset, choose] = useState<number | null>(null);
  const options = instants(local, habit.zone);
  const selected = options.length === 1 ? options[0] : options.find(o => o.offsetMinutes === offset);
  const min = Math.max(Date.parse(habit.streakStartedAt), retrospective ? now - 7 * 86400000 : 0);
  const time = selected && Date.parse(selected.occurredAt);
  const valid =
    time !== undefined &&
    Math.floor(time / 1000) <= Math.floor(now / 1000) &&
    Math.floor(time / 1000) >= Math.floor(min / 1000);
  const field = <>
    <label>وقت الواقعة حسب <bdi dir="ltr">{habit.zone}</bdi>
      <input dir="ltr" autoComplete="off" type="datetime-local" step={1} value={local}
        onChange={e => { setLocal(e.target.value); choose(null); }} />
    </label>
    {options.length > 1 && <div className={s.row}>وقت متكرّر، حدّد فرق التوقيت
      {options.map(option => <button key={option.offsetMinutes} aria-pressed={offset === option.offsetMinutes}
        onClick={() => choose(option.offsetMinutes)}><bdi dir="ltr">{option.occurredAt.slice(-6)}</bdi></button>)}
    </div>}
    {!valid && <p className="text-(--crimson-text)">اختر وقتًا صالحًا من بداية الفترة الحالية وحتى الآن{retrospective && ' خلال آخر سبعة أيام'}.</p>}
  </>;
  return { field, selected: valid ? selected : undefined };
}

export function HabitSelect({ habits, current, select }: {
  habits: HabitCard[]; current?: HabitCard; select: (id: string) => void;
}) {
  return <label>الختم
    <select autoComplete="off" value={current?.id ?? ''} onChange={e => select(e.target.value)}>
      {!current && <option value="" disabled>ختم جديد</option>}
      {habits.map(h => <option key={h.id} value={h.id}>{h.title}{h.archivedAt && ' (مؤرشف)'}</option>)}
    </select>
  </label>;
}
