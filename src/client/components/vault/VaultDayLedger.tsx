'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { VaultBreakthrough, VaultHistoryResult } from '@/domain/vault/contracts';
import { localTime } from '@/client/vault/time';
import { formatNumber } from '@/domain/i18n/ar';
import { moods, Stamp, triggers, Vector } from './Fields';
import { EventManageModal } from './EventManageModal';
import {
  VaultLedgerFilterBar,
  type VaultDatePreset,
  type VaultKindOption,
  type VaultStatusFilter,
} from './VaultLedgerFilterBar';
import s from './vault.module.css';

type BucketRow = VaultHistoryResult['buckets'][number];
type EventRow = VaultHistoryResult['events'][number];

const EVENT_LABELS: Record<EventRow['kind'], string> = {
  near: 'انزلاق',
  relapse: 'انتكاسة',
  resist: 'صدّ هجمة',
  offline_resist: 'صمود سابق',
  salve: 'بلسم',
  redemption: 'تعافٍ',
};

const BUCKET_LABELS: Record<BucketRow['kind'], string> = {
  daily: 'عائد يومي',
  minor: 'هدف صغير',
  major: 'هدف كبير',
};

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function formatArabicDay(isoDate: string): string {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(Date.UTC(y!, m! - 1, d!)));
  } catch {
    return isoDate;
  }
}

function dedupeById<T extends { id: string | number }>(a: readonly T[], b: readonly T[]): T[] {
  const map = new Map<string | number, T>();
  for (const x of a) map.set(x.id, x);
  for (const x of b) map.set(x.id, x);
  return Array.from(map.values());
}

function PricingFormula({ pricing, prevRank }: { pricing: BucketRow['pricing']; prevRank?: number | null }) {
  if (!pricing) return null;
  const rank = typeof pricing.rank === 'number' ? pricing.rank : null;
  const gap = typeof pricing.realmGap === 'number' ? pricing.realmGap : null;
  const qiRaw = typeof pricing.qiRaw === 'number' ? pricing.qiRaw : null;
  const mult = typeof pricing.mult === 'number' ? pricing.mult : null;
  const iw = typeof pricing.iwLevels === 'number' ? pricing.iwLevels : null;
  const essBase = typeof pricing.essenceBase === 'number' ? pricing.essenceBase : null;
  const jumped = rank !== null && prevRank !== null && prevRank !== undefined && rank > prevRank;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs opacity-85">
      {rank !== null && (
        <span className="rounded border px-1.5 py-0.5">
          المرتبة <bdi dir="ltr">#{rank}</bdi>
          {pricing.realmNameAr ? ` (${pricing.realmNameAr})` : ''}
        </span>
      )}
      {gap !== null && pricing.qiUnit === 'bp' && qiRaw !== null && (
        <span className="rounded border px-1.5 py-0.5">
          <bdi dir="ltr">
            {(qiRaw / 100).toFixed(2)}% × {formatNumber(gap)}
            {mult && mult !== 1 ? ` × ${mult.toFixed(2)}` : ''}
          </bdi>
        </span>
      )}
      {pricing.essenceScaled && essBase !== null && essBase > 0 && iw !== null && (
        <span className="rounded border px-1.5 py-0.5">
          جوهر: <bdi dir="ltr">{essBase} × {((30 + iw) / 30).toFixed(2)}</bdi>
        </span>
      )}
      {jumped && (
        <span
          className="rounded border px-1.5 py-0.5 font-semibold"
          style={{ borderColor: 'var(--gold-border)', background: 'var(--gold-wash)', color: 'var(--gold)' }}
        >
          ارتفع بعد الاختراق للمرتبة <bdi dir="ltr">#{rank}</bdi>
        </span>
      )}
    </div>
  );
}

interface DayGroup {
  date: string;
  buckets: BucketRow[];
  events: EventRow[];
  breakthroughs: VaultBreakthrough[];
  accruedQi: number;
  pendingQi: number;
  mintedQi: number;
  accruedStones: number;
  accruedEssence: number;
  eventNetQi: number;
}

export function VaultDayLedger({ session, habitId }: { session: Ready; habitId: string | null }) {
  const { read, snapshot, offline, mutationVersion } = session;
  const selectedHabit = habitId ? snapshot.habits.find((h) => h.id === habitId) : null;
  const zone = selectedHabit?.zone ?? snapshot.habits[0]?.zone ?? 'Africa/Cairo';
  const todayIso = snapshot.todayIso;

  const [selectedKinds, setSelectedKinds] = useState<VaultKindOption[]>([]);
  const [status, setStatus] = useState<VaultStatusFilter>('all');
  const [datePreset, setDatePreset] = useState<VaultDatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<VaultHistoryResult | null>(null);
  const [fetching, setFetching] = useState(false);
  const [dayCollapsedOverrides, setDayCollapsedOverrides] = useState<Record<string, boolean>>({});
  const [collapseAllState, setCollapseAllState] = useState<boolean | null>(null);
  const [manageTarget, setManageTarget] = useState<{ event: EventRow; mode: 'edit' | 'delete' } | null>(null);
  const reqIdRef = useRef(0);

  const habitsById = useMemo(
    () => new Map(snapshot.habits.map((h) => [h.id, h])),
    [snapshot.habits]
  );

  const latestRelapseMsByHabit = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of snapshot.habits) {
      map.set(h.id, Date.parse(h.streakStartedAt));
    }
    return map;
  }, [snapshot.habits]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const effectiveDates = useMemo(() => {
    if (datePreset === '7d') return { from: addDaysIso(todayIso, -6), to: todayIso };
    if (datePreset === '30d') return { from: addDaysIso(todayIso, -29), to: todayIso };
    if (datePreset === 'month') return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
    if (datePreset === 'custom') return { from: dateFrom || undefined, to: dateTo || undefined };
    return { from: undefined, to: undefined };
  }, [datePreset, dateFrom, dateTo, todayIso]);

  const fetchChunk = useCallback(
    async (dayCursor?: string) => {
      const reqId = ++reqIdRef.current;
      setFetching(true);
      try {
        const res = await read({
          op: 'history',
          habitId,
          dayLimit: 15,
          dayCursor,
          includeBuckets: true,
          kinds: selectedKinds.length > 0 ? selectedKinds : undefined,
          status: status !== 'all' ? status : undefined,
          dateFrom: effectiveDates.from,
          dateTo: effectiveDates.to,
          search: search || undefined,
        });
        if (reqId !== reqIdRef.current || !res) return;
        setHistory((prev) =>
          !dayCursor || !prev
            ? res
            : {
                events: dedupeById(prev.events, res.events),
                runs: dedupeById(prev.runs, res.runs),
                buckets: dedupeById(prev.buckets, res.buckets),
                breakthroughs: dedupeById(prev.breakthroughs, res.breakthroughs),
                nextCursor: res.nextCursor,
                nextDayCursor: res.nextDayCursor,
              }
        );
      } finally {
        if (reqId === reqIdRef.current) setFetching(false);
      }
    },
    [read, habitId, selectedKinds, status, effectiveDates.from, effectiveDates.to, search]
  );

  useEffect(() => {
    const t = setTimeout(() => void fetchChunk(), 0);
    return () => clearTimeout(t);
  }, [fetchChunk, mutationVersion]);

  const resetFilters = () => {
    setSelectedKinds([]); setStatus('all'); setDatePreset('all');
    setDateFrom(''); setDateTo(''); setSearchInput(''); setSearch('');
  };

  const activeFilterCount =
    selectedKinds.length + (status !== 'all' ? 1 : 0) + (datePreset !== 'all' ? 1 : 0) + (search ? 1 : 0);

  const prevRankByBucketId = useMemo(() => {
    const map = new Map<string, number | null>();
    if (!history) return map;
    const sorted = [...history.buckets]
      .filter((b) => b.kind === 'daily')
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
    const lastByHabit = new Map<string, number>();
    for (const b of sorted) {
      map.set(b.id, lastByHabit.get(b.habitId) ?? null);
      const r = typeof b.pricing?.rank === 'number' ? b.pricing.rank : null;
      if (r !== null) lastByHabit.set(b.habitId, r);
    }
    return map;
  }, [history]);

  const dayGroups = useMemo<DayGroup[]>(() => {
    if (!history) return [];
    const byDate = new Map<string, DayGroup>();
    const ensure = (d: string): DayGroup => {
      let g = byDate.get(d);
      if (!g) {
        g = {
          date: d, buckets: [], events: [], breakthroughs: [],
          accruedQi: 0, pendingQi: 0, mintedQi: 0, accruedStones: 0, accruedEssence: 0, eventNetQi: 0,
        };
        byDate.set(d, g);
      }
      return g;
    };

    for (const b of history.buckets) {
      const d = localTime(Date.parse(b.dueAt), zone).slice(0, 10);
      const g = ensure(d);
      g.buckets.push(b);
      if (!b.voidedAt) {
        g.accruedQi += b.payout.qi;
        g.accruedStones += b.payout.stones;
        g.accruedEssence += b.payout.essence;
        if (!b.claimedAt) g.pendingQi += b.payout.qi;
        if (b.settled && !b.settled.reversedByEventId) g.mintedQi += b.settled.minted.qi;
      }
    }
    for (const e of history.events) {
      const d = localTime(Date.parse(e.occurredAt), zone).slice(0, 10);
      const g = ensure(d);
      g.events.push(e);
      g.eventNetQi += e.delta && 'qi' in e.delta ? Number(e.delta.qi) : 0;
    }
    for (const bt of history.breakthroughs ?? []) {
      byDate.get(bt.localDay)?.breakthroughs.push(bt);
    }
    return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [history, zone]);

  const isDayCollapsed = useCallback(
    (date: string) => {
      if (date in dayCollapsedOverrides) return Boolean(dayCollapsedOverrides[date]);
      if (collapseAllState !== null) return collapseAllState;
      return false;
    },
    [dayCollapsedOverrides, collapseAllState]
  );

  const allExpanded = dayGroups.length > 0 && dayGroups.every((g) => !isDayCollapsed(g.date));
  const allCollapsed = dayGroups.length > 0 && dayGroups.every((g) => isDayCollapsed(g.date));

  const expandAllDays = () => {
    setDayCollapsedOverrides({});
    setCollapseAllState(false);
  };

  const collapseAllDays = () => {
    setDayCollapsedOverrides({});
    setCollapseAllState(true);
  };

  return (
    <section className={s.panel + ' space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0">السجل اليومي التفصيلي {habitId === null ? '(جميع الأختام)' : ''}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {dayGroups.length > 1 && (
            <>
              <button
                type="button"
                onClick={expandAllDays}
                disabled={allExpanded}
                className="text-xs"
              >
                توسيع الكل
              </button>
              <button
                type="button"
                onClick={collapseAllDays}
                disabled={allCollapsed}
                className="text-xs"
              >
                طيّ الكل
              </button>
            </>
          )}
          {activeFilterCount > 0 && (
            <button type="button" onClick={resetFilters}>
              مسح الفلاتر (<bdi dir="ltr">{activeFilterCount}</bdi>)
            </button>
          )}
        </div>
      </div>

      <VaultLedgerFilterBar
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        status={status}
        onStatusChange={setStatus}
        datePreset={datePreset}
        onDatePresetChange={setDatePreset}
        dateFrom={dateFrom}
        onDateFromChange={setDateFrom}
        dateTo={dateTo}
        onDateToChange={setDateTo}
        selectedKinds={selectedKinds}
        onToggleKind={(k) =>
          setSelectedKinds((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
        }
        onClearKinds={() => setSelectedKinds([])}
      />

      {fetching && !history ? (
        <p>جارٍ تحميل السجل اليومي…</p>
      ) : dayGroups.length === 0 ? (
        <p>لا توجد بيانات مطابقة للفلاتر الحالية.</p>
      ) : (
        <div className="space-y-3">
          {dayGroups.map((group) => {
            const collapsed = isDayCollapsed(group.date);
            return (
              <div
                key={group.date}
                className="overflow-hidden rounded-xl border"
                style={{ borderColor: 'var(--hairline-strong)' }}
              >
                <button
                  type="button"
                  onClick={() =>
                    setDayCollapsedOverrides((prev) => ({
                      ...prev,
                      [group.date]: !isDayCollapsed(group.date),
                    }))
                  }
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-start"
                  style={{ background: 'var(--surface)' }}
                  aria-expanded={!collapsed}
                >
                  <div>
                    <strong>{formatArabicDay(group.date)}</strong>{' '}
                    <small className="opacity-75">(<bdi dir="ltr">{group.date}</bdi>)</small>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular">
                    {group.accruedQi > 0 && (
                      <span style={{ color: 'var(--jade)' }}>
                        مستحق <bdi dir="ltr">+{formatNumber(group.accruedQi)} Qi</bdi>
                      </span>
                    )}
                    {group.pendingQi > 0 && (
                      <span style={{ color: 'var(--gold)' }}>
                        معلّق <bdi dir="ltr">{formatNumber(group.pendingQi)} Qi</bdi>
                      </span>
                    )}
                    {group.mintedQi > 0 && (
                      <span>أُضيف <bdi dir="ltr">+{formatNumber(group.mintedQi)} Qi</bdi></span>
                    )}
                    {group.accruedStones > 0 && (
                      <span style={{ color: 'var(--gold)' }}><bdi dir="ltr">+{formatNumber(group.accruedStones)}</bdi> حجر</span>
                    )}
                    {group.accruedEssence > 0 && (
                      <span style={{ color: 'var(--jade)' }}><bdi dir="ltr">+{formatNumber(group.accruedEssence)}</bdi> جوهر</span>
                    )}
                    {group.eventNetQi !== 0 && (
                      <span style={{ color: group.eventNetQi > 0 ? 'var(--jade)' : 'var(--crimson-text)' }}>
                        أحداث <bdi dir="ltr">{group.eventNetQi > 0 ? `+${group.eventNetQi}` : group.eventNetQi} Qi</bdi>
                      </span>
                    )}
                    <span className="opacity-70">{collapsed ? 'عرض' : 'طي'}</span>
                  </div>
                </button>

                {!collapsed && (
                  <div className="space-y-2 p-3">
                    {group.breakthroughs.map((bt) => (
                      <div
                        key={`bt:${bt.id}`}
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={{ borderColor: 'var(--gold-border)', background: 'var(--gold-wash)' }}
                      >
                        <strong style={{ color: 'var(--gold)' }}>
                          ⚡ اختراق رتبة: من المرتبة <bdi dir="ltr">#{bt.fromRank}</bdi> إلى{' '}
                          <bdi dir="ltr">#{bt.toRank}</bdi> ({bt.realmNameAr})
                        </strong>
                        {bt.fromGap && bt.toGap && (
                          <div className="mt-0.5 opacity-90">
                            فجوة المرتبة زادت من <bdi dir="ltr">{formatNumber(bt.fromGap)}</bdi> إلى{' '}
                            <bdi dir="ltr">{formatNumber(bt.toGap)} Qi</bdi> — لذلك ارتفعت استحقاقات الأيام التالية تلقائياً.
                          </div>
                        )}
                      </div>
                    ))}

                    {group.events.map((e) => {
                      const evHabit = (e.habitId ? habitsById.get(e.habitId) : undefined) ?? (habitId ? habitsById.get(habitId) : undefined);
                      const isActiveHabit = !!evHabit && !evHabit.archivedAt;
                      const canEditEvent = isActiveHabit && (e.kind === 'relapse' || e.kind === 'near' || e.kind === 'offline_resist');
                      const canDeleteEvent = isActiveHabit && (e.kind === 'relapse' || e.kind === 'near' || e.kind === 'resist' || e.kind === 'offline_resist');
                      return (
                      <div key={`ev:${e.id}`} className={s.line}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong>{EVENT_LABELS[e.kind]}</strong>
                            {habitId === null && e.habitTitle && (
                              <span className="rounded border px-1.5 py-0.5 text-xs">{e.habitTitle}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Stamp at={e.occurredAt} zone={evHabit?.zone ?? zone} />
                            {canEditEvent && (
                              <button
                                type="button"
                                className="text-xs"
                                disabled={session.disabled}
                                onClick={() => setManageTarget({ event: e, mode: 'edit' })}
                              >
                                تعديل
                              </button>
                            )}
                            {canDeleteEvent && (
                              <button
                                type="button"
                                className="text-xs"
                                disabled={session.disabled}
                                style={{ color: 'var(--crimson-text)', borderColor: 'var(--crimson-border)' }}
                                onClick={() => setManageTarget({ event: e, mode: 'delete' })}
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>
                        {(e.trigger || e.mood) && (
                          <div className="text-xs opacity-80">
                            {e.trigger && <span>المثير: {triggers[e.trigger]} </span>}
                            {e.mood && <span>· الحالة: {moods[e.mood]}</span>}
                          </div>
                        )}
                        {e.note && <p className="m-0 text-sm">{e.note}</p>}
                        {e.delta && <Vector value={e.delta} />}
                        {e.reversal && 'qi' in e.reversal && (e.reversal.qi !== 0 || e.reversal.stones !== 0) && (
                          <small style={{ color: 'var(--crimson-text)' }}>
                            استرداد دفعات سابقة: <bdi dir="ltr">{e.reversal.qi} Qi / {e.reversal.stones}</bdi> حجر
                          </small>
                        )}
                        <PricingFormula pricing={e.pricing} />
                      </div>
                      );
                    })}

                    {group.buckets.map((b) => {
                      const stateLabel = b.voidedAt
                        ? 'ملغى'
                        : b.claimedAt
                          ? b.settled?.reversedByEventId ? 'مستلم ثم معكوس' : 'مستلم'
                          : 'بانتظار الاستلام';
                      const hasOffset =
                        b.offsetApplied &&
                        (b.offsetApplied.qi > 0 || b.offsetApplied.essence > 0 || b.offsetApplied.contribution > 0);
                      return (
                        <div key={`b:${b.id}`} className={s.line}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {habitId === null && b.habitTitle && (
                                <span className="rounded border px-1.5 py-0.5 text-xs font-semibold">{b.habitTitle}</span>
                              )}
                              <strong>{BUCKET_LABELS[b.kind]} — اليوم <bdi dir="ltr">{b.day}</bdi></strong>
                              {b.record && (
                                <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}>
                                  أول رقم قياسي
                                </span>
                              )}
                              <span
                                className="rounded border px-1.5 py-0.5 text-[11px]"
                                style={{
                                  borderColor: b.voidedAt ? 'var(--crimson-border)' : b.claimedAt ? 'var(--jade-border)' : 'var(--gold-border)',
                                }}
                              >
                                {stateLabel}
                              </span>
                            </div>
                            <Stamp at={b.dueAt} zone={zone} />
                          </div>
                          <Vector value={b.payout} />
                          {b.settled && hasOffset && (
                            <small className="block opacity-85">
                              صافي مُضاف للرصيد: <bdi dir="ltr">{b.settled.minted.qi} Qi</bdi> · تسوية دين سابق:{' '}
                              <bdi dir="ltr">{b.offsetApplied!.qi} Qi</bdi>
                            </small>
                          )}
                          <PricingFormula pricing={b.pricing} prevRank={prevRankByBucketId.get(b.id)} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {history?.nextDayCursor && (
        <button type="button" disabled={fetching || offline} onClick={() => void fetchChunk(history.nextDayCursor!)}>
          {fetching ? 'جارٍ تحميل 15 يومًا أقدم…' : 'تحميل 15 يومًا أقدم'}
        </button>
      )}

      {manageTarget && (() => {
        const targetHabit =
          (manageTarget.event.habitId ? habitsById.get(manageTarget.event.habitId) : undefined) ??
          (habitId ? habitsById.get(habitId) : undefined);
        if (!targetHabit) return null;
        const latestStart = latestRelapseMsByHabit.get(targetHabit.id) ?? 0;
        const hasNewerRelapse =
          manageTarget.event.kind === 'relapse' && Date.parse(manageTarget.event.occurredAt) < latestStart;
        return (
          <EventManageModal
            session={session}
            event={manageTarget.event}
            habit={targetHabit}
            hasNewerRelapse={hasNewerRelapse}
            initialMode={manageTarget.mode}
            onClose={() => setManageTarget(null)}
            onChanged={() => void fetchChunk()}
          />
        );
      })()}
    </section>
  );
}
