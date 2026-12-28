'use client';

import { useState } from 'react';
import { useCultivation } from '@/client/store/cultivation-provider';
import { IconChevronDown } from '../icons';
import { DisciplineDetails } from './DisciplineDetails';

export function TodayDisciplineStrip() {
  const { data, isOffline } = useCultivation();
  const [open, expand] = useState(false);
  if (!data) return null;
  const { behavioralStatus: boosts, tribulationStatus: guard } = data;
  const minutes = Math.floor((guard?.todayActiveSeconds ?? boosts?.todayActiveSeconds ??
    data.todayBlocks.reduce((sum, block) => sum + block.active_seconds, 0)) / 60);
  const target = guard?.dailyMinMinutes ?? data.settings.tribulation.daily_min_minutes;
  const exempt = guard?.isRestDayToday || guard?.hasLeaveTalismanToday || guard?.hasGraceDayToday || guard?.enabled === false;
  const debt = data.accountState.stone_balance < 0;
  const penalty = guard?.yesterdayEvaluation?.status === 'penalized';
  const quarantine = guard?.pausedYesterdayByQuarantine || data.pendingQuarantineCount > 0;
  const urgent = isOffline || debt || penalty;
  const alert = isOffline ? 'دون اتصال' : debt ? 'دين أحجار' : penalty ? 'محنة الأمس'
    : quarantine ? 'مراجعة معلّقة' : exempt ? 'معفى اليوم' : minutes >= target ? 'اكتمل الهدف'
    : 'متبقٍ ' + (target - minutes) + ' د';
  const passes = boosts?.gracePassesAvailable ?? guard?.gracePassesAvailable ?? 0;

  return (
    <section className="rounded-2xl border border-(--hairline) bg-(--surface-lift) px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-64">
          <strong>تركيز اليوم <bdi dir="ltr">{minutes}/{target}</bdi> د</strong>
          <progress aria-label="دقائق الخلوة" max={Math.max(target, 1)} value={minutes}
            className="h-1.5 w-0 flex-1 overflow-hidden rounded-full accent-(--jade)" />
          <strong role="status" className={`rounded-full px-2 py-1 ${urgent ? 'bg-(--crimson-wash) text-(--crimson-text)'
            : quarantine ? 'bg-(--gold-wash) text-(--gold)' : 'bg-(--jade-wash) text-(--jade)'}`}>{alert}</strong>
        </div>
        <span className="rounded-full bg-(--surface) px-2 py-1">
          كسر الجليد {boosts?.iceBreakerEarnedToday ? '✓' : boosts?.iceBreakerEnabled ? 'قيد الإنجاز' : 'متوقف'}
        </span>
        <span className="rounded-full bg-(--jade-wash) px-2 py-1 text-(--jade)">تنفّس <bdi dir="ltr">{passes}</bdi></span>
        <button type="button" className="tap-target flex items-center gap-1 font-bold text-(--jade)"
          aria-label="تفاصيل المحنة والالتزام" aria-expanded={open} aria-controls="discipline-details"
          onClick={() => expand(!open)}>
          تفاصيل<span className="hidden sm:inline"> المحنة والالتزام</span>
          <IconChevronDown size={14} className={open ? 'rotate-180' : ''} />
        </button>
      </div>
      <div id="discipline-details" hidden={!open}>{open && <DisciplineDetails />}</div>
    </section>
  );
}
