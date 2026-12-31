import { useState } from 'react';
import {
  resolveVaultEssence,
  resolveVaultQi,
  type VaultScalingContext,
} from '@/domain/vault/curve';
import {
  resources,
  severityPreset,
  type HabitRules,
  type QiUnit,
  type RewardVector,
} from '@/domain/vault/rules';
import { units } from './Fields';
import s from './vault.module.css';

const presets = { light: 'خفيفة', medium: 'متوسطة', heavy: 'شديدة الخطورة' };
const scalarFields = {
  growth_rate: ['معدل النمو اليومي', 1, 1.2, 0.0001],
  cap_mult: ['سقف المضاعف', 1, 20, 0.01],
  record_bp: ['زيادة أول رقم قياسي (%)', 0, 100, 0.01],
  loss_stones: ['خسارة الأحجار عند الانتكاسة', 1, 5000, 1],
  wound_points: ['نقاط الإجهاد', 8, 25, 1],
  wound_hours: ['ساعات الإجهاد', 1, 168, 1],
  quest_minutes: ['دقائق التعافي', 30, 240, 1],
  quest_hours: ['مهلة التعافي بالساعات', 1, 48, 1],
  near_default: ['نسبة الانزلاق الافتراضية (%)', 1, 100, 1],
  timer_minutes: ['دقائق الصمود', 3, 30, 1],
  crisis_limit: ['مرات مكافأة الصمود أسبوعيًا', 1, 14, 1],
  crisis_heart: ['نقاط القلب عند الصمود', 0, 20, 1],
} as const;

type NumberProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  update: (n: number) => void;
};

export function NumberField({ label, value, min, max, step = 1, hint, update }: NumberProps) {
  return (
    <label>
      <span>{label}</span>
      <input
        required
        type="number"
        min={min}
        max={max}
        step={step}
        autoComplete="off"
        dir="ltr"
        inputMode={step < 1 ? 'decimal' : 'numeric'}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => update(e.target.valueAsNumber)}
      />
      {hint && <small className="opacity-80">{hint}</small>}
    </label>
  );
}

const fixedLimits = { qi: 5000, stones: 500, essence: 1000, contribution: 500 };

export function RewardFields({
  value,
  update,
  minor,
  qiUnit = 'fixed',
  essenceScaled = false,
  scaling,
}: {
  value: RewardVector;
  update: (v: RewardVector) => void;
  minor?: boolean;
  qiUnit?: QiUnit;
  essenceScaled?: boolean;
  scaling?: VaultScalingContext;
}) {
  const isBp = qiUnit === 'bp';
  const gap = scaling?.realmGap ?? 2500;
  const nextGap = scaling?.nextRealmGap ?? 2700;
  const iw = scaling?.iwLevels ?? 0;

  return (
    <div className={s.grid}>
      {resources.map((k) => {
        if (minor && k === 'contribution') return null;
        if (k === 'qi' && isBp) {
          const curQi = resolveVaultQi(value.qi, 'bp', gap);
          const nextQi = resolveVaultQi(value.qi, 'bp', nextGap);
          return (
            <NumberField
              key={k}
              label="تشي (% من فجوة المرتبة)"
              min={0}
              max={100}
              step={0.01}
              value={Number.isFinite(value.qi) ? value.qi / 100 : NaN}
              hint={value.qi > 0 ? `= ${curQi} Qi الآن · ${nextQi} بالمرتبة التالية` : '0 Qi'}
              update={(pct) => update({ ...value, qi: Number.isFinite(pct) ? Math.round(pct * 100) : NaN })}
            />
          );
        }
        if (k === 'essence' && essenceScaled) {
          const curEs = resolveVaultEssence(value.essence, true, iw);
          const mult = ((30 + iw) / 30).toFixed(2);
          return (
            <NumberField
              key={k}
              label="جوهر أساسي (متدرّج مع العالم)"
              min={0}
              max={fixedLimits.essence}
              step={1}
              value={value.essence}
              hint={value.essence > 0 ? `= ${curEs} جوهر الآن (×${mult})` : '0 جوهر'}
              update={(n) => update({ ...value, essence: n })}
            />
          );
        }
        return (
          <NumberField
            key={k}
            label={units[k]}
            min={0}
            max={fixedLimits[k]}
            value={value[k]}
            update={(n) => update({ ...value, [k]: n })}
          />
        );
      })}
    </div>
  );
}

function fmtQiRaw(raw: number, unit: QiUnit) {
  return unit === 'bp' ? `${(raw / 100).toFixed(2)}%` : `${raw}`;
}

function describe(r: HabitRules) {
  const unit = r.qi_unit ?? 'fixed';
  const vector = (v: RewardVector) =>
    `${fmtQiRaw(v.qi, unit)} / ${v.stones} / ${v.essence}${r.essence_scaled ? '×' : ''} / ${v.contribution}`;
  return {
    'الشدّة': presets[r.severity],
    'نمط التشي': unit === 'bp' ? 'نسبة مئوية من المرتبة' : 'رقم ثابت',
    'تدرّج الجوهر': r.essence_scaled ? 'تلقائي مع العالم' : 'ثابت',
    'العائد اليومي': vector(r.daily),
    'مكافأة الصمود': vector(r.crisis),
    'خسارة التشي': fmtQiRaw(r.loss_qi, unit),
    ...Object.fromEntries(
      (Object.keys(scalarFields) as (keyof typeof scalarFields)[]).map((k) => [
        scalarFields[k][0],
        k === 'record_bp' ? r[k] / 100 : r[k],
      ])
    ),
    'إجهاد الانزلاق': r.near_wound ? 'نعم' : 'لا',
    'الأهداف': r.milestones
      .map((m) => [m.day, m.tier === 'major' ? 'كبيرة' : 'صغيرة', vector(m.reward)].join(' · '))
      .join('، '),
  } as Record<string, string | number>;
}

type Props = { rules: HabitRules; scaling?: VaultScalingContext; update: (value: HabitRules) => void };

export function RuleEditor({ rules, scaling, update }: Props) {
  const [preset, choose] = useState<HabitRules['severity']>();
  const before = describe(rules);
  const replacement = preset && { ...severityPreset(preset), savings: rules.savings };
  const after = replacement && describe(replacement);
  const savings = rules.savings;
  const qiUnit = rules.qi_unit ?? 'fixed';
  const isBp = qiUnit === 'bp';
  const gap = scaling?.realmGap ?? 2500;
  const nextGap = scaling?.nextRealmGap ?? 2700;
  const iw = scaling?.iwLevels ?? 0;

  return (
    <section className={s.panel}>
      <h2>قواعد الختم</h2>
      {scaling && (
        <div className={s.notice}>
          <strong>مرجع التدرّج الحيّ:</strong> المرتبة <bdi dir="ltr">#{scaling.rank}</bdi>{' '}
          ({scaling.realmNameAr}) · فجوة المرتبة <bdi dir="ltr">{scaling.realmGap} Qi</bdi> ·
          معامل جوهر العالم <bdi dir="ltr">×{((30 + iw) / 30).toFixed(2)}</bdi> ({iw} مستوى معلم)
        </div>
      )}

      <div className={s.row}>
        {(Object.keys(presets) as (keyof typeof presets)[]).map((k) => (
          <button key={k} aria-pressed={k === rules.severity} onClick={() => choose(k)}>
            قالب {presets[k]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 text-xs">
        <label>
          <input
            type="checkbox"
            checked={isBp}
            onChange={(e) => update({ ...rules, qi_unit: e.target.checked ? 'bp' : 'fixed' })}
          />
          حساب التشي كنسبة مئوية من فجوة المرتبة (%)
        </label>
        <label>
          <input
            type="checkbox"
            checked={rules.essence_scaled}
            onChange={(e) => update({ ...rules, essence_scaled: e.target.checked })}
          />
          تدرّج جوهر العالم تلقائيًا مع مستويات العالم الداخلي
        </label>
      </div>

      {replacement && after && (
        <div className={s.notice}>
          <h3>مراجعة استبدال القيم والأهداف</h3>
          <small>ترتيب الموارد: التشي ثم الأحجار ثم الجوهر ثم المساهمة. المدّخرات محفوظة.</small>
          {Object.keys(after)
            .filter((k) => before[k] !== after[k])
            .map((k) => (
              <div key={k} className={s.line}>
                <strong>{k}</strong>
                <p>من <bdi dir="ltr">{before[k]}</bdi></p>
                <p>إلى <bdi dir="ltr">{after[k]}</bdi></p>
              </div>
            ))}
          <div className={s.row}>
            <button onClick={() => { update(replacement); choose(undefined); }}>تأكيد الاستبدال</button>
            <button onClick={() => choose(undefined)}>إلغاء</button>
          </div>
        </div>
      )}

      <h3>العائد اليومي الأساسي</h3>
      <RewardFields
        value={rules.daily}
        qiUnit={qiUnit}
        essenceScaled={rules.essence_scaled}
        scaling={scaling}
        update={(daily) => update({ ...rules, daily })}
      />

      <div className={s.grid}>
        {isBp ? (
          <NumberField
            label="خسارة التشي عند الانتكاسة (% من فجوة المرتبة)"
            min={0.01}
            max={100}
            step={0.01}
            value={Number.isFinite(rules.loss_qi) ? rules.loss_qi / 100 : NaN}
            hint={
              Number.isFinite(rules.loss_qi)
                ? `= ${resolveVaultQi(rules.loss_qi, 'bp', gap)} Qi الآن · ${resolveVaultQi(rules.loss_qi, 'bp', nextGap)} بالمرتبة التالية`
                : undefined
            }
            update={(pct) => update({ ...rules, loss_qi: Number.isFinite(pct) ? Math.round(pct * 100) : NaN })}
          />
        ) : (
          <NumberField
            label="خسارة التشي (ثابت)"
            min={1}
            max={50000}
            value={rules.loss_qi}
            update={(loss_qi) => update({ ...rules, loss_qi })}
          />
        )}

        {(Object.keys(scalarFields) as (keyof typeof scalarFields)[]).map((k) => {
          const [label, min, max, step] = scalarFields[k];
          const scale = k === 'record_bp' ? 100 : 1;
          return (
            <NumberField
              key={k}
              label={label}
              min={min}
              max={max}
              step={step}
              value={rules[k] / scale}
              update={(n) => update({ ...rules, [k]: scale === 100 ? Math.round(n * 100) : n })}
            />
          );
        })}
      </div>

      {rules.quest_hours > rules.wound_hours && <p>مهلة التعافي يجب ألّا تتجاوز مدة الإجهاد.</p>}
      <label>
        <input
          type="checkbox"
          checked={rules.near_wound}
          onChange={(e) => update({ ...rules, near_wound: e.target.checked })}
        />
        إجهاد القلب عند الانزلاق افتراضيًا
      </label>

      <h3>مكافأة صدّ الهجمة</h3>
      <RewardFields
        value={rules.crisis}
        qiUnit={qiUnit}
        essenceScaled={rules.essence_scaled}
        scaling={scaling}
        update={(crisis) => update({ ...rules, crisis })}
      />

      <label>
        <input
          type="checkbox"
          checked={!!savings}
          onChange={(e) =>
            update({
              ...rules,
              savings: e.target.checked ? { currency: 'EGP', minorUnitsPerDay: 0, minutesPerDay: 0 } : null,
            })
          }
        />
        حساب المدّخرات اليومية
      </label>
      {savings && (
        <div className={s.grid}>
          <label>
            العملة
            <select
              dir="ltr"
              value={savings.currency}
              autoComplete="off"
              onChange={(e) => update({ ...rules, savings: { ...savings, currency: e.target.value } })}
            >
              {Intl.supportedValuesOf('currency').map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <NumberField
            label="أصغر وحدات العملة يوميًا"
            min={0}
            max={10000000}
            value={savings.minorUnitsPerDay}
            update={(minorUnitsPerDay) => update({ ...rules, savings: { ...savings, minorUnitsPerDay } })}
          />
          <NumberField
            label="دقائق يوميًا"
            min={0}
            max={1440}
            value={savings.minutesPerDay}
            update={(minutesPerDay) => update({ ...rules, savings: { ...savings, minutesPerDay } })}
          />
        </div>
      )}
    </section>
  );
}
