'use client';

import { IconSparkles } from '@/client/components/icons';
import type { BreakthroughChronicleRow } from '@/client/types/bootstrap';
import { formatDurationAr, formatNumber } from '@/domain/i18n/ar';

export function DaoChronicleSection({ entries }: { entries: BreakthroughChronicleRow[] }) {
  return (
    <section
      className="space-y-3 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div>
        <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
          حوليات الداو (سجل الاختراقات)
        </h3>
        <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
          الأرشيف الزمني لكل اختراق مرتبة موثق في رحلتك
        </p>
      </div>

      {entries.length === 0 ? (
        <div
          className="rounded-xl border p-5 text-center text-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          لم يُسجل أي اختراق بعد — كل اختراق قادم سيُخلَّد هنا مع أرقامك ولحظته.
        </div>
      ) : (
        <ol className="m-0 list-none space-y-2.5 p-0">
          {entries.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5"
              style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <IconSparkles size={15} style={{ color: 'var(--gold)' }} />
                  <span className="font-display text-sm font-bold" style={{ color: 'var(--ink)' }}>
                    {row.realm_name_ar}
                  </span>
                  <span
                    className="tabular rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                  >
                    <bdi dir="ltr">
                      #{row.from_rank} → #{row.to_rank}
                    </bdi>
                  </span>
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  {row.tier} •{' '}
                  <bdi dir="ltr">
                    {new Date(row.reached_at).toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'medium' })}
                  </bdi>
                  {row.days_since_prev !== null ? ` • بعد ${row.days_since_prev} يوم` : ''}
                </div>
              </div>

              <div className="tabular flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                <span style={{ color: 'var(--jade)' }}>
                  <bdi dir="ltr">{formatNumber(row.cumulative_qi_at)} Qi</bdi>
                </span>
                <span style={{ color: 'var(--ink-soft)' }}>
                  قلب الداو <bdi dir="ltr">{row.dao_heart_at}%</bdi>
                </span>
                {row.longest_block_sec_at > 0 ? (
                  <span style={{ color: 'var(--gold)' }}>
                    أطول خلوة {formatDurationAr(row.longest_block_sec_at)}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
