'use client';

import { useSectClaims } from '@/client/hooks/use-sect-claims';
import type { SectMissionEvaluation } from '@/domain/sect';

export function ClaimAllButton({ missions }: { missions: readonly SectMissionEvaluation[] }) {
  const queue = useSectClaims();
  const eligible = [...new Map(missions.filter(queue.canEnqueue).map(m => [m.claimKey, m])).values()];
  const count = eligible.length;
  const total = eligible.reduce((sum, { rewards }) => ({
    qi: sum.qi + rewards.qi, stones: sum.stones + rewards.stones,
    essence: sum.essence + rewards.essence, contribution: sum.contribution + rewards.contribution,
  }), { qi: 0, stones: 0, essence: 0, contribution: 0 });
  return (
    <div className="flex min-h-[44px] flex-wrap items-center gap-3">
      <strong aria-live="polite">المكافآت المتاحة <bdi dir="ltr">{count}</bdi></strong>
      {count > 0 && <div className="flex flex-wrap gap-2 text-xs font-bold text-(--jade)">
        <bdi dir="ltr">+{total.qi} Qi</bdi>
        <span><bdi dir="ltr">+{total.stones}</bdi> حجر</span>
        <span><bdi dir="ltr">+{total.essence}</bdi> جوهر</span>
        <span><bdi dir="ltr">+{total.contribution}</bdi> مساهمة</span>
      </div>}
      {count >= 2 && <button type="button" className="tap-target rounded-xl bg-(--jade) px-4 text-sm font-bold text-(--jade-contrast)"
        onClick={() => queue.enqueueClaimAll(eligible)}>استلام الكل</button>}
    </div>
  );
}
