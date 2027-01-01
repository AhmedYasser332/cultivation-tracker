'use client';

import { useState } from 'react';
import type { JourneyHeatmapDay } from '@/domain/gamification';
import { formatDurationAr } from '@/domain/i18n/ar';

export function selectedDay(days: readonly JourneyHeatmapDay[], date: string | null) {
  return days.find(day => day.date === date) ?? days.at(-1) ?? null;
}

export function JourneyHeatmap({ days }: { days: JourneyHeatmapDay[] }) {
  const [week, changeWeek] = useState(0);
  const end = days.length - week * 7;
  const start = Math.max(0, end - 7);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const selected = selectedDay(days, selectedDate);

  const levelBg = (level: JourneyHeatmapDay['level']) => {
    switch (level) {
      case 4:
        return 'var(--jade)';
      case 3:
        return 'var(--jade-border)';
      case 2:
        return 'var(--jade-wash)';
      case 1:
        return 'var(--gold-wash)';
      default:
        return 'var(--surface)';
    }
  };

  return (
    <section
      className="space-y-3 rounded-2xl border p-1.5 sm:p-4"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            خريطة رحلة الـ 120 يوماً
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            اضغط على أي يوم لمعاينة مدة الخلوة أو الاختراقات أو المحن
          </p>
        </div>
        {selected ? (
          <div
            className="tabular rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink)' }}
          >
            <bdi dir="ltr">{selected.date}</bdi> •{' '}
            <span style={{ color: 'var(--jade)' }}>{formatDurationAr(selected.activeSeconds)}</span>
            {selected.hasBreakthrough ? (
              <span className="ms-1.5" style={{ color: 'var(--gold)' }}>
                ★ اختراق
              </span>
            ) : null}
            {selected.wasPenalized ? (
              <span className="ms-1.5" style={{ color: 'var(--crimson-text)' }}>
                • محنة
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs lg:hidden">
        <button type="button" className="tap-target ct-surface-btn rounded-xl border px-2.5" disabled={start === 0}
          aria-label="الأسبوع السابق"
          onClick={() => { changeWeek(week + 1); setSelectedDate(days[start - 1]?.date ?? null); }}>السابق</button>
        <bdi dir="ltr" className="tabular font-semibold">{days[start]?.date}</bdi>
        <button type="button" className="tap-target ct-surface-btn rounded-xl border px-2.5" disabled={!week}
          aria-label="الأسبوع التالي"
          onClick={() => { changeWeek(week - 1); setSelectedDate(days[end]?.date ?? null); }}>التالي</button>
      </div>
      <div className="grid min-w-0 grid-cols-7 gap-1 lg:grid-cols-20">
        {days.map((d, i) => {
          const isSelected = selected?.date === d.date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setSelectedDate(d.date)}
              title={`${d.date}: ${formatDurationAr(d.activeSeconds)}`}
              aria-label={`يوم ${d.date}: ${formatDurationAr(d.activeSeconds)}`}
              aria-pressed={isSelected}
              className={`relative flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-md border lg:min-h-[30px] ${i < start || i >= end ? 'hidden lg:flex' : ''}`}
              style={{
                background: levelBg(d.level),
                borderColor: isSelected ? 'var(--ink)' : 'var(--hairline)',
              }}
            >
              <span className="text-xs lg:hidden" style={{ color: d.level === 4 ? 'var(--jade-contrast)' : 'var(--ink)' }}>{d.date.slice(-2)}</span>
              {d.hasBreakthrough ? (
                <span
                  aria-hidden="true"
                  className="absolute end-1 bottom-1 h-1.5 w-1.5 rounded-full"
                  style={{ background: 'var(--gold)' }}
                />
              ) : d.wasPenalized ? (
                <span
                  aria-hidden="true"
                  className="absolute end-1 bottom-1 h-1.5 w-1.5 rounded-full"
                  style={{ background: 'var(--crimson)' }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
        <div className="flex items-center gap-1.5">
          <span>أقل</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="inline-block h-3 w-3 rounded-[3px] border"
              style={{ background: levelBg(lvl), borderColor: 'var(--hairline)' }}
            />
          ))}
          <span>4س+</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: 'var(--gold)' }} />
            اختراق مرتبة
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: 'var(--crimson)' }} />
            محنة تقصير
          </span>
        </div>
      </div>
    </section>
  );
}
