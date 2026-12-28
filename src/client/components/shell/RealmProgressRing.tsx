import type { RealmProgressSnapshot } from '@/domain/realms';
import { formatNumber } from '@/domain/i18n/ar';

export function RealmProgressRing({ progress }: { progress: RealmProgressSnapshot }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress.progressPct)));
  return (
    <div className="relative grid size-[82px] shrink-0 place-items-center sm:size-[112px]" role="progressbar"
      aria-label="التقدم في المرتبة" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" fill="none" aria-hidden>
        <circle cx="50" cy="50" r="46" stroke="var(--sky-border)" strokeWidth="5" />
        <circle cx="50" cy="50" r="46" pathLength="100" stroke="var(--sky-accent)" strokeWidth="5"
          strokeDasharray={`${pct} 100`} strokeLinecap="round" />
        <circle cx="50" cy="50" r="40" stroke="var(--sky-border)" />
      </svg>
      <div className="text-center">
        <bdi dir="ltr" className="text-lg font-bold sm:text-xl">{pct}%</bdi>
        {progress.stepDelta != null && <bdi dir="ltr" className="hidden text-[10px] text-(--sky-muted) sm:block">
          {formatNumber(progress.currentInRealm)}/{formatNumber(progress.stepDelta)}
        </bdi>}
      </div>
    </div>
  );
}
