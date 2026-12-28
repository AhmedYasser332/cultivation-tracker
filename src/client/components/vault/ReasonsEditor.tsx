import s from './vault.module.css';

export function ReasonsEditor({ reasons, update }: { reasons: string[]; update: (items: string[]) => void }) {
  return <section className={s.panel}>
    <h2>أسباب الثبات · <bdi dir="ltr">{reasons.length}/20</bdi></h2>
    {reasons.map((value, i) => <div className={s.row} key={i}>
      <label className="grow">السبب {i + 1}
        <input value={value} autoComplete="off" maxLength={200} required
          onChange={e => update(reasons.map((r, j) => i === j ? e.target.value : r))} />
      </label>
      <button onClick={() => update(reasons.filter((_, j) => i !== j))}>حذف</button>
    </div>)}
    <button disabled={reasons.length >= 20} onClick={() => update([...reasons, ''])}>إضافة سبب</button>
  </section>;
}
