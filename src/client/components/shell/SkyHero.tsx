'use client';

import { useCultivation } from '@/client/store/cultivation-provider';
import { breakthroughReadiness } from '@/client/store/breakthrough-readiness';
import { FLEDGLING_SPECTRUM } from '@/domain/realms';
import { formatNumber } from '@/domain/i18n/ar';
import { RankBadge } from './RankBadge';
import { RealmProgressRing } from './RealmProgressRing';
import { HeroBalances } from './HeroBalances';

export function SkyHero() {
  const { data, setActiveTab } = useCultivation();
  if (!data) return null;
  const { realmProgress, accountState } = data;
  const { currentRealm, nextRealm, fledglingSpectrum, qiDeficit } = realmProgress;
  const { progress, blocked } = breakthroughReadiness(data);
  return (
    <section aria-label="مرتبة الصقل" className="relative isolate mb-4 grid items-center gap-3 overflow-hidden rounded-2xl border border-(--sky-border) bg-(--sky-bg) p-3 text-(--sky-ink) sm:p-5 lg:grid-cols-[1fr_40%]">
      <svg aria-hidden="true" viewBox="0 0 1440 100" preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 -z-10 h-3/4 w-full opacity-25">
        <path d="M0 54 L180 22 L370 50 L610 14 L870 46 L1120 18 L1310 48 L1440 28 V100 H0Z" fill="var(--mtn-1)" />
        <path d="M0 64 L250 38 L520 62 L790 30 L1080 58 L1300 36 L1440 54 V100 H0Z" fill="var(--mtn-2)" />
      </svg>
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex shrink-0 flex-col items-center gap-2">
          <RealmProgressRing progress={realmProgress} />
          {fledglingSpectrum && <div className="flex gap-1" title={fledglingSpectrum.activeColor.name_ar}>
            {FLEDGLING_SPECTRUM.map((color, index) => <span key={color.id} className="size-1.5 rounded-full"
              style={{ background: color.hex, opacity: index < fledglingSpectrum.litCount ? 1 : 0.28 }} />)}
          </div>}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2">
            <h1 className="m-0 font-display text-xl font-bold sm:text-2xl">{currentRealm.name_ar}</h1>
            <RankBadge />
            <span className="text-xs text-(--sky-gold)">
              {currentRealm.tier}
              {data.activeEffects?.equipped_dao_title ? ` · ${data.activeEffects.equipped_dao_title}` : ''}
            </span>
          </div>
          <p className="my-1 text-xs leading-relaxed text-(--sky-muted)">{currentRealm.lore_summary}</p>
          {qiDeficit > 0 && <strong className="text-xs text-(--sky-gold)">عجز التشي <bdi dir="ltr">-{formatNumber(qiDeficit)} Qi</bdi></strong>}
          {progress.isApex ? <strong>بلغت القمة العليا</strong> : progress.canBreakthrough ? (
            <button type="button" onClick={() => setActiveTab('world')}
              className="tap-target mt-1 rounded-xl bg-(--sky-accent) px-3 text-xs font-bold text-(--sky-bg)">
              {blocked ?? 'اختراق المرتبة إلى ' + nextRealm?.name_ar} · طقس العالم
            </button>
          ) : <div className="text-xs">التالي {nextRealm?.name_ar} · متبقٍ <bdi dir="ltr" className="font-bold text-(--sky-accent)">{formatNumber(progress.qiRemainingToNext)} Qi</bdi></div>}
        </div>
      </div>
      <HeroBalances account={accountState} />
    </section>
  );
}
