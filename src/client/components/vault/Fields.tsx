import { useCallback, useState } from 'react';
import { instants, localMinute } from '@/client/vault/time';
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
  return <bdi dir="ltr">{localMinute(Date.parse(at), zone).replace('T', ' ')}</bdi>;
}

export interface OccurrenceOptions {
  retrospective?: boolean;
  minMs?: number;
  initialMs?: number;
  allowSameMinuteAsMin?: boolean;
  strictAfterMin?: boolean;
  label?: string;
}

export function useOccurrence(
  habit: Pick<HabitCard, 'zone' | 'streakStartedAt'>,
  now: number,
  optionsOrRetrospective: boolean | OccurrenceOptions = false
) {
  const opts: OccurrenceOptions =
    typeof optionsOrRetrospective === 'boolean'
      ? { retrospective: optionsOrRetrospective }
      : optionsOrRetrospective;
  const retrospective = opts.retrospective ?? false;
  const [local, setLocal] = useState(() => localMinute(opts.initialMs ?? now, habit.zone));
  const [offset, choose] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);

  const setLocalFromInstant = useCallback(
    (iso: string) => {
      const ms = Date.parse(iso);
      if (!Number.isFinite(ms)) return;
      const wall = localMinute(ms, habit.zone);
      setLocal(wall);
      setTouched(true);
      const matches = instants(wall, habit.zone);
      if (matches.length > 1) {
        const exact = matches.find((m) => Math.floor(Date.parse(m.occurredAt) / 60000) === Math.floor(ms / 60000));
        choose(exact ? exact.offsetMinutes : null);
      } else {
        choose(null);
      }
    },
    [habit.zone]
  );

  const options = instants(local, habit.zone);
  const selected = options.length === 1 ? options[0] : options.find((o) => o.offsetMinutes === offset);
  const min =
    opts.minMs !== undefined
      ? opts.minMs
      : Math.max(Date.parse(habit.streakStartedAt), retrospective ? now - 7 * 86400000 : 0);
  const time = selected && Date.parse(selected.occurredAt);
  const minMinute = Math.floor(min / 60000);
  const timeMinute = time !== undefined ? Math.floor(time / 60000) : undefined;
  const nowMinute = Math.floor(now / 60000);

  let valid = time !== undefined && timeMinute !== undefined && timeMinute <= nowMinute;
  if (valid && time !== undefined && timeMinute !== undefined) {
    if (opts.strictAfterMin) {
      valid = time > min;
    } else if (opts.allowSameMinuteAsMin) {
      valid = timeMinute >= minMinute;
    } else {
      valid = time >= min;
    }
  }

  const field = (
    <>
      <label>
        {opts.label ?? <>وقت الواقعة حسب <bdi dir="ltr">{habit.zone}</bdi></>}
        <input
          dir="ltr"
          autoComplete="off"
          type="datetime-local"
          step={60}
          value={local}
          onChange={(e) => {
            setLocal(e.target.value);
            choose(null);
            setTouched(true);
          }}
        />
      </label>
      {options.length > 1 && (
        <div className={s.row}>
          وقت متكرّر، حدّد فرق التوقيت
          {options.map((option) => (
            <button
              type="button"
              key={option.offsetMinutes}
              aria-pressed={offset === option.offsetMinutes}
              onClick={() => {
                choose(option.offsetMinutes);
                setTouched(true);
              }}
            >
              <bdi dir="ltr">{option.occurredAt.slice(-6)}</bdi>
            </button>
          ))}
        </div>
      )}
      {!valid && (
        <p className="text-(--crimson-text)">
          اختر وقتًا صالحًا {opts.minMs === undefined ? 'من بداية الفترة الحالية وحتى الآن' : 'ضمن النطاق المسموح وحتى الآن'}
          {retrospective && ' خلال آخر سبعة أيام'}.
        </p>
      )}
    </>
  );
  return { field, selected: valid ? selected : undefined, local, touched, setLocalFromInstant };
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
