'use client';

import { useCultivation } from '@/client/store/cultivation-provider';

export function RankBadge() {
  const { data, toggleAtlas, atlasOpen } = useCultivation();
  if (!data) return null;
  const rank = data.accountState.current_realm_rank;
  return (
    <button type="button" onClick={toggleAtlas} aria-haspopup="dialog" aria-expanded={atlasOpen}
      aria-label={`المرتبة ${rank} من 39، عرض أطلس المراتب`}
      className="tap-target relative shrink-0 touch-manipulation rounded-full border border-(--sky-border) bg-(--sky-surface) px-2 text-xs font-bold text-(--sky-gold)">
      <bdi dir="ltr">#{rank}/39</bdi>
      {data.realmProgress.canBreakthrough && <span aria-hidden="true" className="absolute end-1 top-0 size-2 rounded-full bg-(--sky-gold)" />}
    </button>
  );
}
