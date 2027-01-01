import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';
import { BehavioralBoostersPanel } from './BehavioralBoostersPanel';
import { TribulationBanner } from './TribulationBanner';

export function DisciplineDetails() {
  const { data } = useCultivationData();
  const { navigateTo } = useCultivationNavigation();
  if (!data) return null;
  return (
    <div className="space-y-3 border-t border-(--hairline) py-3">
      {data.tribulationStatus && <TribulationBanner tribulation={data.tribulationStatus}
        activeDebuff={data.effectiveDaoHeart?.activeDebuff ?? 0} onGoToShop={() => navigateTo({ tab: 'shop', shopSubTab: 'catalog', shopCategory: 3 })} />}
      <BehavioralBoostersPanel />
    </div>
  );
}
