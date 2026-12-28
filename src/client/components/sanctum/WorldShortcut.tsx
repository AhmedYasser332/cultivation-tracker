import { useCultivation } from '@/client/store/cultivation-provider';
import { IconGlobe } from '../icons';
import { formatNumber } from '@/domain/i18n/ar';
import { prewarmCultivatorStage } from '../inner-world/stage/prewarm';

export function WorldShortcut() {
  const { data, setActiveTab } = useCultivation();
  const world = data?.innerWorld;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-(--sky-bg) p-4 text-(--sky-ink)">
      <div className="flex items-center gap-3">
        <IconGlobe size={26} className="shrink-0 text-(--sky-accent)" />
        <div>
          <strong>العالم الداخلي {world && '· ' + world.weather.labelAr}</strong>
          {world && <div className="text-xs text-(--sky-muted)">
            الخلايا المستيقظة <bdi dir="ltr">{formatNumber(world.cells.ratioPct)}%</bdi> ·
            {' '}<bdi dir="ltr">+{formatNumber(world.passives.totalQiBonusPct)}% Qi</bdi> ·
            {' '}<bdi dir="ltr">+{formatNumber(world.passives.totalStonesBonusPct)}% أحجار</bdi>
          </div>}
        </div>
      </div>
      <button type="button" className="tap-target rounded-xl border border-(--sky-border) bg-(--sky-surface) px-4 text-sm font-bold text-(--sky-gold)"
        onPointerEnter={prewarmCultivatorStage}
        onFocus={prewarmCultivatorStage}
        onClick={() => setActiveTab('world')}>فتح العالم الداخلي ثلاثي الأبعاد</button>
    </section>
  );
}
