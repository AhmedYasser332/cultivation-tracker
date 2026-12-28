import { useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { Result } from '@/client/vault/transport';
import { resources } from '@/domain/vault/rules';
import { Stamp, Vector } from './Fields';
import s from './vault.module.css';

export function useClaim(session: Ready) {
  const [receipt, setReceipt] = useState<Result<'claim'>>();
  async function submit(habitId: string | null) {
    const result = await session.write({ op: 'claim', habitId, attest: true, through: session.snapshot.serverNow });
    if (result) setReceipt(result);
  }
  return { receipt, submit };
}

export function ClaimTray({ session, claim }: { session: Ready; claim: ReturnType<typeof useClaim> }) {
  const { habits, serverNow } = session.snapshot;
  const totals = { qi: 0, stones: 0, essence: 0, contribution: 0 };
  for (const habit of habits) for (const k of resources) totals[k] += habit.pending[k];
  const { receipt } = claim;
  return <section className={s.panel}>
    <h2>إجمالي المستحقات</h2>
    {resources.some(k => totals[k]) ? <>
      <Vector value={totals} />
      <small>حتى <Stamp at={serverNow} zone={habits[0]!.zone} />، قبل تسوية أي مبالغ مرحّلة.</small>
      <button className={s.primary + ' w-full text-lg'} disabled={session.disabled}
        onClick={() => claim.submit(null)}>أشهد بالصمود — استلام الكل</button>
    </> : <p>لا توجد مستحقات بانتظارك الآن.</p>}
    {receipt && <div role="status" className={s.line}>
      استُلمت {receipt.bucketCount} دفعات. الصافي
      <Vector value={receipt.paid} />
      {resources.some(k => receipt.appliedOffsets[k]) && <>تسويات سابقة<Vector value={receipt.appliedOffsets} /></>}
    </div>}
  </section>;
}
