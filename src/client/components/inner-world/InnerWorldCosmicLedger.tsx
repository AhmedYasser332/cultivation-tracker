'use client';

import { useState } from 'react';
import { IconBook, IconChevronDown } from '@/client/components/icons';
import type { InnerWorldSnapshot } from '@/client/types/bootstrap';
import { COSMIC_UNITS, formatCosmicScale, formatScientificExact } from '@/domain/inner-world';
import type { InnerWorldUnitMode } from '@/domain/types';

interface Props {
  innerWorld: InnerWorldSnapshot;
  rank: number;
  scope: 'total' | 'primary' | 'cells';
  unitMode: InnerWorldUnitMode;
}

const METRIC_LABELS: Array<{
  key: keyof InnerWorldSnapshot['total'];
  labelAr: string;
  accent: 'jade' | 'gold' | 'ink';
}> = [
  { key: 'beings', labelAr: 'الكائنات الواعية', accent: 'jade' },
  { key: 'planets', labelAr: 'الكواكب المسكونة', accent: 'ink' },
  { key: 'starSystems', labelAr: 'المنظومات النجمية', accent: 'ink' },
  { key: 'galaxies', labelAr: 'المجرات', accent: 'gold' },
  { key: 'universes', labelAr: 'الأكوان', accent: 'gold' },
  { key: 'multiverses', labelAr: 'الأكوان المتعددة', accent: 'jade' },
  { key: 'hyperverses', labelAr: 'الأكوان الفائقة', accent: 'gold' },
  { key: 'omniverses', labelAr: 'الأكوان الشاملة', accent: 'jade' },
];

export function InnerWorldCosmicLedger({ innerWorld, rank, scope, unitMode }: Props) {
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  const activeBucket =
    scope === 'primary'
      ? innerWorld.primary
      : scope === 'cells'
        ? innerWorld.cells
        : innerWorld.total;

  return (
    <div className="space-y-5">
      {/* 1. 8-Metric Cosmic Scale Grid + Glossary */}
      <section
        aria-label="السجل الكوني للعالم الداخلي"
        className="space-y-3 rounded-2xl border p-4 sm:p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
              السجل الكوني للعوالم المستضافة
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              {scope === 'total'
                ? 'الإجمالي الموحد: العالم الأصلي + خلايا الجسد الـ 50 تريليون'
                : scope === 'primary'
                  ? 'نطاق العالم الداخلي الأصلي (مسار التشي)'
                  : rank < 13
                    ? 'خلايا الجسد الـ 50 تريليون تستيقظ عند رتبة بناء الأساس (13)'
                    : `خلايا الجسد المستيقظة: ${formatCosmicScale(innerWorld.cells.awakened, unitMode)} (${innerWorld.cells.ratioPct.toFixed(1)}%)`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGlossaryOpen((v) => !v)}
            aria-expanded={glossaryOpen}
            className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
          >
            <IconBook size={14} />
            <span>دليل الوحدات الكونية</span>
            <IconChevronDown
              size={14}
              className={`transition-transform ${glossaryOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* 8 Metrics */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {METRIC_LABELS.map((m) => {
            const val = activeBucket[m.key];
            const color =
              val <= 0
                ? 'var(--ink-muted)'
                : m.accent === 'jade'
                  ? 'var(--jade)'
                  : m.accent === 'gold'
                    ? 'var(--gold)'
                    : 'var(--ink)';
            return (
              <div
                key={m.key}
                title={val > 0 ? `القيمة العلمية: ${formatScientificExact(val)}` : 'لم يُفتح بعد'}
                className="rounded-xl border p-3"
                style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
              >
                <div className="text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                  {m.labelAr}
                </div>
                <div className="tabular mt-1 text-base font-bold sm:text-lg" style={{ color }}>
                  {val > 0 ? formatCosmicScale(val, unitMode) : '—'}
                </div>
                {val >= 1e6 ? (
                  <div className="tabular mt-0.5 text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                    <bdi dir="ltr">{formatScientificExact(val)}</bdi>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Collapsible Cosmic Units Glossary */}
        {glossaryOpen ? (
          <div
            className="rounded-xl border p-3 text-xs"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)' }}
          >
            <div className="mb-2 font-bold" style={{ color: 'var(--ink)' }}>
              سُلّم وحدات الصقل الكونية (كل درجة = ألف ضعف سابقتها)
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {COSMIC_UNITS.map((u) => (
                <div
                  key={u.exp}
                  className="flex items-center justify-between rounded-lg border px-2.5 py-1.5"
                  style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
                >
                  <span className="font-bold" style={{ color: 'var(--jade)' }}>
                    {u.name}
                  </span>
                  <span className="tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    <bdi dir="ltr">10^{u.exp}</bdi>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Cultivator Census Pyramid Table */}
      <section
        aria-label="تعداد الصاقلين في عوالمك"
        className="space-y-3 rounded-2xl border p-4 sm:p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
              تعداد الصاقلين داخل عوالمك
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              هرم الصاقلين المستضافين داخل العالم الأصلي وخلايا الجسد (ضغط قوانين عالمك يُقيّد أعلى صاقل داخله بـ 3 مراتب على الأقل دون مرتبتك)
            </p>
          </div>
          <span
            className="tabular rounded-full px-3 py-1 text-xs font-bold"
            style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
          >
            إجمالي الصاقلين: {formatCosmicScale(innerWorld.totalCultivators, unitMode)}
          </span>
        </div>

        {innerWorld.census.length === 0 ? (
          <div className="py-6 text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
            تبدأ استضافة الصاقلين داخل العالم الداخلي بعد استقرار أول كوكب عند رتبة التحول الملكي (الرتبة 7 وما فوق).
          </div>
        ) : (
          <>
            {/* Compact Mobile Cards (< sm) — zero clipping on 360px screens */}
            <div className="space-y-2 sm:hidden">
              {innerWorld.census.map((row) => (
                <div
                  key={row.rank}
                  className="rounded-xl border p-3 text-xs"
                  style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="tabular font-bold" style={{ color: 'var(--ink-muted)' }}>
                        <span dir="ltr" className="inline-block">#{row.rank}</span>
                      </span>
                      <span className="font-bold" style={{ color: 'var(--ink)' }}>
                        {row.nameAr}
                      </span>
                      {row.isApex ? (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                          style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                        >
                          أعلى صاقلين
                        </span>
                      ) : null}
                    </div>
                    <strong className="tabular shrink-0 font-bold" style={{ color: 'var(--jade)' }}>
                      {formatCosmicScale(row.totalCount, unitMode)}
                    </strong>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    <span>
                      الأصلي:{' '}
                      <strong className="tabular" style={{ color: 'var(--ink-soft)' }}>
                        {row.primaryCount > 0 ? formatCosmicScale(row.primaryCount, unitMode) : '—'}
                      </strong>
                    </span>
                    <span>
                      الـ 50T خلية:{' '}
                      <strong className="tabular" style={{ color: 'var(--ink-soft)' }}>
                        {row.cellsCount > 0 ? formatCosmicScale(row.cellsCount, unitMode) : '—'}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Table (>= sm) */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--hairline)', color: 'var(--ink-muted)' }}>
                    <th className="px-2 py-2 text-start font-semibold">المرتبة</th>
                    <th className="px-2 py-2 text-start font-semibold">العالم الأصلي</th>
                    <th className="px-2 py-2 text-start font-semibold">الـ 50T خلية</th>
                    <th className="px-2 py-2 text-end font-semibold">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {innerWorld.census.map((row) => (
                    <tr
                      key={row.rank}
                      className="ct-row-hover"
                      style={{ borderBottom: '1px solid var(--hairline)' }}
                    >
                      <td className="px-2 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="tabular font-bold" style={{ color: 'var(--ink-muted)' }}>
                            <span dir="ltr" className="inline-block">#{row.rank}</span>
                          </span>
                          <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                            {row.nameAr}
                          </span>
                          {row.isApex ? (
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                            >
                              أعلى صاقلين
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="tabular px-2 py-2.5" style={{ color: 'var(--ink-soft)' }}>
                        {row.primaryCount > 0 ? formatCosmicScale(row.primaryCount, unitMode) : '—'}
                      </td>
                      <td className="tabular px-2 py-2.5" style={{ color: 'var(--ink-soft)' }}>
                        {row.cellsCount > 0 ? formatCosmicScale(row.cellsCount, unitMode) : '—'}
                      </td>
                      <td className="tabular px-2 py-2.5 text-end font-bold" style={{ color: 'var(--jade)' }}>
                        {formatCosmicScale(row.totalCount, unitMode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
