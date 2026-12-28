import { useCultivation } from '@/client/store/cultivation-provider';
import { BehavioralBoostersPanel } from './BehavioralBoostersPanel';
import { TribulationBanner } from './TribulationBanner';

export function DisciplineDetails() {
  const { data, setActiveTab } = useCultivation();
  if (!data) return null;
  return (
    <div className="space-y-3 border-t border-(--hairline) py-3">
      {data.tribulationStatus && <TribulationBanner tribulation={data.tribulationStatus}
        activeDebuff={data.effectiveDaoHeart?.activeDebuff ?? 0} onGoToShop={() => setActiveTab('shop')} />}
      <BehavioralBoostersPanel />
    </div>
  );
}
