'use client';

import { useEffect, useState } from 'react';
import { IconClock } from '../icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { LedgerFeedItem } from '@/client/types/bootstrap';
import { formatDurationAr, formatNumber, formatSignedDelta } from '@/domain/i18n/ar';

const projectNamesCache = new Map<string, Map<string, string>>();

export function TodaySessions() {
  const { data, isOffline, setActiveTab } = useCultivation();
  const blockKeys = data?.todayBlocks.map(b => b.block_key).join('|') ?? '';
  const needsLedgerFallback = Boolean(data?.todayBlocks.some((b) => b.projectName === undefined));
  const [projects, setProjects] = useState<Map<string, string>>(
    () => (blockKeys ? projectNamesCache.get(blockKeys) : undefined) ?? new Map()
  );
  const cachedProjects = blockKeys ? projectNamesCache.get(blockKeys) : undefined;
  const effectiveProjects = cachedProjects ?? projects;
  useEffect(() => {
    if (!blockKeys || isOffline || !needsLedgerFallback) return;
    if (projectNamesCache.has(blockKeys)) return;
    const controller = new AbortController();
    let active = true;
    // Only the existing ledger response includes per-block project names; cached per block-key set.
    fetch('/api/ledger?filter=toggl&limit=30', { credentials: 'same-origin', signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ items: LedgerFeedItem[] }>) : Promise.reject()))
      .then(({ items }) => {
        if (!active) return;
        const names = new Map<string, string>();
        for (const item of items) {
          const key = item.metadata_json?.block_key;
          if (typeof key === 'string' && item.projects?.length) {
            names.set(key, item.projects.map(p => p.name).join(' · '));
          }
        }
        if (projectNamesCache.size > 16) projectNamesCache.clear();
        projectNamesCache.set(blockKeys, names);
        setProjects(names);
      })
      .catch(() => { /* Keep sessions available without optional project metadata. */ });
    return () => { active = false; controller.abort(); };
  }, [blockKeys, isOffline, needsLedgerFallback]);

  if (!data) return null;
  const { todayBlocks, last7dBlocks } = data;
  const todayTotalSec = todayBlocks.reduce((s, b) => s + b.active_seconds, 0);
  const weekTotalSec = last7dBlocks.reduce((s, b) => s + b.active_seconds, 0);
  return (
    <section
      className="rounded-2xl border p-5"
      style={{
        background: 'var(--surface-lift)',
        borderColor: 'var(--hairline)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <div>
          <h2 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            خلوات اليوم
          </h2>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            اليوم: <strong className="tabular">{formatDurationAr(todayTotalSec)}</strong> • آخر 7 أيام:{' '}
            <strong className="tabular">{formatDurationAr(weekTotalSec)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-medium"
        >
          عرض السجل الكامل
        </button>
      </div>

      {todayBlocks.length === 0 ? (
        <div className="py-8 text-center">
          <IconClock size={26} className="mx-auto mb-2 opacity-50" />
          <p className="m-0 text-sm" style={{ color: 'var(--ink-muted)' }}>
            لا توجد خلوات مكتملة اليوم بعد.
          </p>
        </div>
      ) : (
        <ul className="m-0 mt-3 list-none divide-y p-0" style={{ ['--tw-divide-color' as string]: 'var(--hairline)' }}>
          {todayBlocks.map((b) => (
            <li key={b.block_key} className="ct-row-hover -mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  <span>{formatDurationAr(b.active_seconds)}</span>
                  {b.excluded_gap_seconds > 0 ? (
                    <span className="text-[11px] font-normal" style={{ color: 'var(--ink-muted)' }}>
                      (استراحات مستبعدة {formatDurationAr(b.excluded_gap_seconds)})
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                  {b.projectName ?? effectiveProjects.get(b.block_key) ?? (b.constituent_entry_ids.length > 1
                    ? `مجمّعة من ${b.constituent_entry_ids.length} جلسات متتالية`
                    : b.source === 'quarantine_late'
                      ? 'معتمدة من الحجر الصحي'
                      : 'جلسة Toggl موثّقة')}
                </div>
              </div>
              <div className="tabular flex items-center gap-2 text-xs font-semibold">
                {(b.qi_multiplier ?? 1) > 1 ? (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px]"
                    style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                  >
                    <bdi dir="ltr">×{Number(b.qi_multiplier).toFixed(2)}</bdi>
                  </span>
                ) : null}
                <span style={{ color: 'var(--jade)' }}>
                  <bdi dir="ltr">{formatSignedDelta(b.net_qi, 'Qi')}</bdi>
                </span>
                <span style={{ color: 'var(--gold)' }}>
                  <bdi dir="ltr">{b.net_stones >= 0 ? '+' : ''}{formatNumber(b.net_stones)}</bdi> حجر
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
