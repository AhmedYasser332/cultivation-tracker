import { useState } from 'react';
import { dailyRewardAtDay, dayMultiplier, type VaultScalingContext } from '@/domain/vault/curve';
import type { HabitRules } from '@/domain/vault/rules';
import s from './vault.module.css';

const metrics = { mult: 'المضاعف', qi: 'تشي', stones: 'أحجار', essence: 'جوهر' };
type Metric = keyof typeof metrics;
type Props = { rules: HabitRules; currentDay?: number; original?: HabitRules; scaling?: VaultScalingContext };

export function RewardCurve({ rules, currentDay = 0, original, scaling }: Props) {
  const [metric, setMetric] = useState<Metric>('mult');
  const [day, setDay] = useState(Math.max(1, currentDay));
  const [table, toggle] = useState(false);
  const last = Math.max(65, currentDay + 5, ...rules.milestones.map(m => m.day));
  const [extended, expand] = useState(currentDay > 90);
  const end = extended ? last : Math.max(65, Math.min(currentDay + 5, 90));
  const selected = Math.min(end, day);
  const value = (d: number, config = rules) => metric === 'mult'
    ? dayMultiplier(d, config.growth_rate, config.cap_mult) : dailyRewardAtDay(d, config, scaling)[metric];
  const fmt = (n: number) => metric === 'mult' ? '×' + n.toFixed(3) : n;
  const max = Math.max(1, value(end), value(end, original));
  const x = (d: number) => 16 + 568 * (d - 1) / (end - 1);
  const y = (d: number, r?: HabitRules) => 178 - 156 * value(d, r) / max;
  const steps = Math.min(500, end - 1);
  const path = (r: HabitRules) => Array.from({ length: steps + 1 }, (_, i) => {
    const d = 1 + Math.round(i * (end - 1) / steps);
    return x(d) + ',' + y(d, r);
  }).join(' ');
  const milestone = rules.milestones.find(m => m.day === selected);
  const start = 1 + Math.floor((selected - 1) / 10) * 10;
  return <section className={s.panel}>
    <h2>منحنى العائد اليومي</h2>
    <div className={s.row}>{(Object.keys(metrics) as Metric[]).map(key =>
      <button key={key} aria-pressed={key === metric} onClick={() => setMetric(key)}>{metrics[key]}</button>)}
      {last > 65 && <button aria-pressed={extended} onClick={() => expand(!extended)}>المدى الكامل</button>}
    </div>
    <div dir="ltr" className="relative">
      <svg viewBox="0 0 600 208" className="block w-full" aria-hidden="true">
        {[0,1,2,3,4].map(i => {
          const d = 1 + Math.round(i * (end - 1) / 4);
          return <g key={d}><path d={'M' + x(d) + ' 16v164'} stroke="var(--hairline)" />
            <text x={x(d)} y="202" textAnchor="middle" fontSize={16} fill="currentColor">{d}</text></g>;
        })}
        {original && <polyline points={path(original)} stroke="var(--ink-muted)" strokeDasharray="7 5" strokeWidth="3" fill="none" />}
        <polyline points={path(rules)} stroke="var(--jade)" strokeWidth="4" fill="none" />
        {rules.milestones.filter(m => m.day <= end).map((m, i) => m.tier === 'major'
          ? <rect key={i} x={x(m.day)-6} y={y(m.day)-6} width="12" height="12" fill="var(--gold)" />
          : <circle key={i} cx={x(m.day)} cy={y(m.day)} r="4" fill="var(--ink)" />)}
        {currentDay > 0 && currentDay <= end && <circle cx={x(currentDay)} cy={y(currentDay)}
          r="10" stroke="var(--gold)" strokeWidth="3" fill="none" />}
        <path d={'M' + x(selected) + ' 10V178M16 ' + y(selected) + 'H584'} stroke="var(--ink)" strokeDasharray="4 3" />
        <circle cx={x(selected)} cy={y(selected)} r="6" fill="var(--jade)" />
      </svg>
      <input className="absolute inset-0 h-full cursor-crosshair opacity-0" type="range" min={1} max={end}
        value={selected} aria-label="يوم الصمود" aria-valuetext={'اليوم ' + selected + '، ' + fmt(value(selected))}
        onChange={e => setDay(Number(e.target.value))} />
    </div>
    <p>اليوم {selected} · <bdi dir="ltr">{fmt(value(selected))}</bdi>
      {milestone && (milestone.tier === 'major' ? ' · هدف كبير' : ' · هدف صغير')}
      {original && <> · قبل التعديل <bdi dir="ltr">{fmt(value(selected, original))}</bdi></>}
    </p>
    <small>المربعات للأهداف الكبيرة والنقاط للصغيرة. الحلقة لليوم المكتمل الحالي ({currentDay}).
      {original && ' الخط المتقطّع قبل التعديل.'} استخدم الأسهم لاختيار يوم.</small>
    <button aria-expanded={table} onClick={() => toggle(!table)}>جدول القيم</button>
    {table && <>
      <table><thead><tr><th>اليوم</th><th>{metrics[metric]}</th>{original && <th>قبل التعديل</th>}</tr></thead>
        <tbody>{Array.from({length: Math.min(10, end - start + 1)}, (_, i) => start + i).map(d =>
          <tr key={d}><td>{d}</td><td><bdi dir="ltr">{fmt(value(d))}</bdi></td>
            {original && <td><bdi dir="ltr">{fmt(value(d, original))}</bdi></td>}</tr>)}</tbody>
      </table>
      <div className={s.row}>
        <button disabled={start === 1} onClick={() => setDay(start - 10)}>السابق</button>
        <button disabled={start + 10 > end} onClick={() => setDay(start + 10)}>التالي</button>
      </div>
    </>}
  </section>;
}
