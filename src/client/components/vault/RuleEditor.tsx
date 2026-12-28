import { useState } from 'react';
import { resources, severityPreset, type HabitRules, type RewardVector } from '@/domain/vault/rules';
import { units } from './Fields';
import s from './vault.module.css';

const presets = { light: 'خفيفة', medium: 'متوسطة', heavy: 'شديدة الخطورة' };
const fields = {
  growth_rate: ['معدل النمو', 1, 1.2, 0.0001],
  cap_mult: ['سقف المضاعف', 1, 20, 0.01],
  record_bp: ['زيادة أول رقم قياسي (%)', 0, 100, 0.01],
  loss_qi: ['خسارة التشي', 1, 50000],
  loss_stones: ['خسارة الأحجار', 1, 5000],
  wound_points: ['نقاط الإجهاد', 8, 25],
  wound_hours: ['ساعات الإجهاد', 1, 168],
  quest_minutes: ['دقائق التعافي', 30, 240],
  quest_hours: ['مهلة التعافي بالساعات', 1, 48],
  near_default: ['نسبة الانزلاق (%)', 1, 100],
  timer_minutes: ['دقائق الصمود', 3, 30],
  crisis_limit: ['مرات المكافأة أسبوعيًا', 1, 14],
  crisis_heart: ['نقاط القلب', 0, 20],
} as const;

type NumberProps = {
  label: string; value: number; min: number; max: number; step?: number; update: (n: number) => void;
};

export function NumberField({ label, value, min, max, step = 1, update }: NumberProps) {
  return <label>{label}
    <input required type="number" min={min} max={max} step={step} autoComplete="off" dir="ltr"
      inputMode={step < 1 ? 'decimal' : 'numeric'} value={Number.isFinite(value) ? value : ''}
      onChange={e => update(e.target.valueAsNumber)} />
  </label>;
}

const limits = { qi: 5000, stones: 500, essence: 1000, contribution: 500 };
export function RewardFields({ value, update, minor }: {
  value: RewardVector; update: (v: RewardVector) => void; minor?: boolean;
}) {
  return <div className={s.grid}>{resources.map(k => minor && k === 'contribution' ? null :
    <NumberField key={k} label={units[k]} min={0} max={limits[k]} value={value[k]}
      update={n => update({ ...value, [k]: n })} />)}</div>;
}

function describe(r: HabitRules) {
  const vector = (v: RewardVector) => resources.map(k => v[k]).join(' / ');
  return {
    'الشدّة': presets[r.severity], 'العائد اليومي': vector(r.daily), 'مكافأة الصمود': vector(r.crisis),
    ...Object.fromEntries((Object.keys(fields) as (keyof typeof fields)[]).map(k =>
      [fields[k][0], k === 'record_bp' ? r[k] / 100 : r[k]])),
    'إجهاد الانزلاق': r.near_wound ? 'نعم' : 'لا',
    'الأهداف': r.milestones.map(m => [m.day, m.tier === 'major' ? 'كبيرة' : 'صغيرة', vector(m.reward)].join(' · ')).join('، '),
  } as Record<string, string | number>;
}

type Props = { rules: HabitRules; update: (value: HabitRules) => void };

export function RuleEditor({ rules, update }: Props) {
  const [preset, choose] = useState<HabitRules['severity']>();
  const before = describe(rules);
  const replacement = preset && { ...severityPreset(preset), savings: rules.savings };
  const after = replacement && describe(replacement);
  const savings = rules.savings;
  return <section className={s.panel}>
    <h2>قواعد الختم</h2>
    <div className={s.row}>{(Object.keys(presets) as (keyof typeof presets)[]).map(k =>
      <button key={k} aria-pressed={k === rules.severity} onClick={() => choose(k)}>{presets[k]}</button>)}</div>
    {replacement && after && <div className={s.notice}>
      <h3>مراجعة استبدال القيم والأهداف</h3>
      <small>ترتيب الموارد هو التشي ثم الأحجار ثم الجوهر ثم المساهمة. المدّخرات محفوظة.</small>
      {Object.keys(after).filter(k => before[k] !== after[k]).map(k => <div key={k} className={s.line}>
        <strong>{k}</strong>
        <p>من <bdi dir="ltr">{before[k]}</bdi></p>
        <p>إلى <bdi dir="ltr">{after[k]}</bdi></p>
      </div>)}
      <div className={s.row}>
        <button onClick={() => { update(replacement); choose(undefined); }}>تأكيد الاستبدال</button>
        <button onClick={() => choose(undefined)}>إلغاء</button>
      </div>
    </div>}
    <h3>العائد اليومي الأساسي</h3>
    <RewardFields value={rules.daily} update={daily => update({ ...rules, daily })} />
    <div className={s.grid}>
      {(Object.keys(fields) as (keyof typeof fields)[]).map(k => {
        const [label, min, max, step] = fields[k];
        const scale = k === 'record_bp' ? 100 : 1;
        return <NumberField key={k} {...{ label, min, max, step }} value={rules[k] / scale}
          update={n => update({ ...rules, [k]: scale === 100 ? Math.round(n * 100) : n })} />;
      })}
    </div>
    {rules.quest_hours > rules.wound_hours && <p>مهلة التعافي يجب ألّا تتجاوز مدة الإجهاد.</p>}
    <label><input type="checkbox" checked={rules.near_wound}
      onChange={e => update({ ...rules, near_wound: e.target.checked })} />إجهاد القلب عند الانزلاق افتراضيًا</label>
    <h3>مكافأة صدّ الهجمة</h3>
    <RewardFields value={rules.crisis} update={crisis => update({ ...rules, crisis })} />
    <label><input type="checkbox" checked={!!savings} onChange={e => update({ ...rules, savings:
      e.target.checked ? { currency: 'EGP', minorUnitsPerDay: 0, minutesPerDay: 0 } : null })} />حساب المدّخرات اليومية</label>
    {savings && <div className={s.grid}>
      <label>العملة
        <select dir="ltr" value={savings.currency} autoComplete="off"
          onChange={e => update({ ...rules, savings: { ...savings, currency: e.target.value } })}>
          {Intl.supportedValuesOf('currency').map(c => <option key={c}>{c}</option>)}
        </select>
      </label>
      <NumberField label="أصغر وحدات العملة يوميًا" min={0} max={10000000} value={savings.minorUnitsPerDay}
        update={minorUnitsPerDay => update({ ...rules, savings: { ...savings, minorUnitsPerDay } })} />
      <NumberField label="دقائق يوميًا" min={0} max={1440} value={savings.minutesPerDay}
        update={minutesPerDay => update({ ...rules, savings: { ...savings, minutesPerDay } })} />
    </div>}
  </section>;
}
