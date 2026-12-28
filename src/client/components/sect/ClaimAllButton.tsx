'use client';

import { useSectClaims } from '@/client/hooks/use-sect-claims';
import type { SectMissionEvaluation } from '@/domain/sect';

export function ClaimAllButton({ missions }: { missions: readonly SectMissionEvaluation[] }) {
  const queue = useSectClaims();
  const eligible = missions.filter(queue.canEnqueue);
  const count = new Set(eligible.map(m => m.claimKey)).size;
  return (
    <div className="flex min-h-[44px] flex-wrap items-center gap-3">
      <strong aria-live="polite">المكافآت المتاحة <bdi dir="ltr">{count}</bdi></strong>
      {count >= 2 && <button type="button" className="tap-target rounded-xl bg-(--jade) px-4 text-sm font-bold text-(--jade-contrast)"
        onClick={() => queue.enqueueClaimAll(eligible)}>استلام الكل</button>}
    </div>
  );
}
