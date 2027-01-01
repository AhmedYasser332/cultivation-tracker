'use client';

import { useState } from 'react';
import { useCultivationData } from '@/client/store/cultivation-provider';
import { scoreManualFocusSession } from '@/domain/seclusion';
import { formatNumber } from '@/domain/i18n/ar';

export function FocusCurveChart() {
  const { data } = useCultivationData();
  const [mode, setMode] = useState<'qi' | 'stones'>('qi');
  const [selected, select] = useState(0);
  if (!data) return null;
  const { settings } = data;
  const qi = mode === 'qi';
  const brackets = qi ? settings.toggl.qi_brackets : settings.toggl.stone_brackets;
  const taper = brackets.find(b => b.end_min === null);
  const bars = brackets.filter(b => b.end_min !== null);
  const peak = Math.max(1, ...bars.map(b => b.mult));
  const sample = bars[selected] ?? bars[0] ?? taper;
  if (!sample) return null;
  const minutes = sample.end_min ?? sample.start_min + 30;
  const score = scoreManualFocusSession(minutes, 1, settings, 0);
  return (
    <section className="space-y-4 rounded-2xl bg-(--sky-bg) p-4 text-(--sky-ink)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 font-bold">منحنى الخلوة</h3>
        <div role="group" aria-label="نوع مضاعف المنحنى" className="flex rounded-xl bg-(--sky-surface) p-1">
          {(['qi', 'stones'] as const).map(key => (
            <button type="button" key={key} aria-pressed={key === mode} onClick={() => { setMode(key); select(0); }}
              className="tap-target rounded-lg px-3 text-xs font-bold aria-pressed:bg-(--sky-accent) aria-pressed:text-(--sky-bg)">
              {key === 'qi' ? 'تشي' : 'أحجار'}
            </button>
          ))}
        </div>
        {taper && <span className="rounded-full border border-(--sky-border) px-3 py-1 text-xs text-(--sky-gold)">
          بعد {taper.start_min} دقيقة <bdi dir="ltr">×{taper.mult}</bdi>
        </span>}
      </div>
      <div dir="ltr" className="grid grid-cols-4 items-end gap-2 sm:grid-cols-8">
        {bars.map((bar, index) => (
          <button type="button" key={bar.start_min} aria-pressed={bar === sample}
            onClick={() => select(index)} onFocus={() => select(index)} onPointerEnter={() => select(index)}
            title={`${bar.start_min}–${bar.end_min} min · ×${bar.mult}`}
            className="tap-target grid gap-1 rounded-lg p-1 text-xs aria-pressed:bg-(--sky-surface)">
            <bdi dir="ltr">×{bar.mult}</bdi>
            <span className="rounded-t-md" style={{ height: Math.max(2, bar.mult / peak * 84),
              background: qi ? 'var(--sky-accent)' : 'var(--sky-gold)', opacity: bar === sample ? 1 : 0.65 }} />
            <bdi dir="ltr">{bar.end_min}</bdi>
          </button>
        ))}
      </div>
      <output className="block rounded-xl bg-(--sky-surface) p-3 text-sm">
        الدقيقة <bdi dir="ltr">{sample.start_min}–{minutes}</bdi> · <bdi dir="ltr">×{sample.mult}</bdi>
        {' '}· المحصلة حتى الدقيقة {minutes} بوزن أساسي ودون مكافآت{' '}
        <bdi dir="ltr">{qi ? formatNumber(score.finalQi) + ' Qi' : formatNumber(score.rawStones) + ' حجر'}</bdi>
      </output>
    </section>
  );
}
