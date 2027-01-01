import { useCultivationData } from '@/client/store/cultivation-provider';
import { breakthroughReadiness } from '@/client/store/breakthrough-readiness';
import { formatNumber } from '@/domain/i18n/ar';

export function BreakthroughRitual({ onOpen }: { onOpen: () => void }) {
  const { data, isOffline } = useCultivationData();
  if (!data) return null;
  const { progress, bonus, heart, required, blocked, surplus } = breakthroughReadiness(data);
  if (!progress.nextRealm) return <p className="text-center text-(--jade)">بلغت القمة العليا</p>;
  const ready = progress.canBreakthrough && !blocked;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--jade-border) bg-(--surface-lift) p-4">
      <div>
        <h2 className="m-0 text-lg font-bold">{ready ? 'جاهز للاختراق' : 'شروط الاختراق'} · {progress.nextRealm.name_ar}</h2>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-(--ink-soft)">
          <span>{progress.canBreakthrough ? 'الفائض' : 'المتبقي'} <bdi dir="ltr">{formatNumber(progress.qiRemainingToNext || surplus)} Qi</bdi></span>
          <span>قلب الداو <bdi dir="ltr">{heart}{required > 0 ? '/' + required : ''}</bdi></span>
          {bonus > 0 && <span>مع الحبة <bdi dir="ltr">+{bonus} Qi</bdi></span>}
          {blocked && <strong className="text-(--crimson-text)">{blocked}</strong>}
        </div>
      </div>
      <button type="button" onClick={onOpen} disabled={isOffline}
        className="tap-target rounded-xl bg-(--jade) px-4 text-sm font-bold text-(--jade-contrast) disabled:opacity-50">
        {ready ? 'بدء طقس الاختراق' : 'عرض تفاصيل الاختراق'}
      </button>
    </section>
  );
}
