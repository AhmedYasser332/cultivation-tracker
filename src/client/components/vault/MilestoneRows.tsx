import { milestoneReward, type VaultScalingContext } from '@/domain/vault/curve';
import { MilestoneSchema, type HabitRules, type MilestoneRule } from '@/domain/vault/rules';
import { NumberField, RewardFields } from './RuleEditor';
import { Vector } from './Fields';
import s from './vault.module.css';

type Props = { rules: HabitRules; scaling?: VaultScalingContext; update: (rules: HabitRules) => void };

export function MilestoneRows({ rules, scaling, update }: Props) {
  const rows = rules.milestones;
  const replace = (index: number, row: MilestoneRule) =>
    update({ ...rules, milestones: rows.map((m, i) => (i === index ? row : m)) });
  const add = (tier: MilestoneRule['tier']) => {
    let day = 1;
    while (rows.some((m) => m.day === day)) day++;
    update({
      ...rules,
      milestones: [
        ...rows,
        {
          day,
          tier,
          reward: { qi: rules.qi_unit === 'bp' ? 100 : 10, stones: 0, essence: 0, contribution: 0 },
        },
      ],
    });
  };
  return (
    <>
      {(['minor', 'major'] as const).map((tier) => (
        <section key={tier} className={s.panel}>
          <h2>{tier === 'minor' ? 'الأهداف الصغيرة' : 'الأهداف الكبيرة'}</h2>
          {rows.map((m, i) =>
            m.tier !== tier ? null : (
              <div className={s.stack + ' ' + s.line} key={i}>
                <div className={s.row}>
                  <NumberField
                    label="اليوم"
                    min={1}
                    max={36500}
                    value={m.day}
                    update={(day) => replace(i, { ...m, day })}
                  />
                  <button onClick={() => update({ ...rules, milestones: rows.filter((_, j) => i !== j) })}>
                    حذف الهدف
                  </button>
                </div>
                <RewardFields
                  value={m.reward}
                  minor={tier === 'minor'}
                  qiUnit={rules.qi_unit}
                  essenceScaled={rules.essence_scaled}
                  scaling={scaling}
                  update={(reward) => replace(i, { ...m, reward })}
                />
                {rows.some((row, j) => i !== j && row.day === m.day) && <p>هذا اليوم مكرّر.</p>}
                {MilestoneSchema.safeParse(m).success && Number.isFinite(rules.record_bp) ? (
                  <div>
                    أول رقم قياسي <bdi dir="ltr">+{rules.record_bp / 100}%</bdi>
                    <Vector value={milestoneReward(m, true, rules.record_bp, rules, scaling)} />
                  </div>
                ) : (
                  <p>حدّد يومًا صالحًا وموردًا واحدًا على الأقل بقيمة موجبة.</p>
                )}
              </div>
            )
          )}
          <button disabled={rows.length >= 64} onClick={() => add(tier)}>
            إضافة هدف {tier === 'minor' ? 'صغير' : 'كبير'}
          </button>
        </section>
      ))}
    </>
  );
}
