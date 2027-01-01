import type {
  LedgerBreakthroughBanner,
  LedgerDaySummary,
  LedgerFeedItem,
} from '@/domain/ledger-types';
import { formatHmsDuration, formatNumber } from '@/domain/i18n/ar';

export interface LedgerBreakdownLine {
  label: string;
  value: string;
  ltr?: boolean;
  tone?: 'neutral' | 'jade' | 'gold' | 'crimson';
}

export interface LedgerDayBucket {
  date: string;
  items: LedgerFeedItem[];
  breakthroughs: LedgerBreakthroughBanner[];
  summary: LedgerDaySummary;
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

export function describeLedgerEntryBreakdown(item: LedgerFeedItem): LedgerBreakdownLine[] {
  if (item.entry_type === 'audit') {
    const details = item.details_json ?? {};
    const keys = Object.keys(details);
    if (keys.length === 0) return [{ label: 'الحدث', value: item.event_type ?? 'تدقيق نظام' }];
    return keys.slice(0, 8).map((k) => ({
      label: k,
      value: typeof details[k] === 'object' ? JSON.stringify(details[k]) : String(details[k]),
      ltr: true,
    }));
  }

  // Stealth privacy invariant: masked inner_balance entries NEVER inspect metadata_json
  if (item.kind === 'inner_balance') {
    return [
      { label: 'النوع', value: 'توازن داخلي (تفاصيل الختم محفوظة داخل الخزنة السرية)' },
      ...(item.effective_date ? [{ label: 'تاريخ الحساب', value: item.effective_date, ltr: true }] : []),
    ];
  }

  const meta = (item.metadata_json ?? {}) as Record<string, unknown>;
  const lines: LedgerBreakdownLine[] = [];

  if (item.source === 'toggl' || item.source === 'quarantine') {
    const sec = item.duration_seconds ?? num(meta.active_seconds);
    if (sec && sec > 0) {
      lines.push({ label: 'مدة الخلوة الفعلية', value: formatHmsDuration(sec), ltr: true, tone: 'jade' });
    }
    const weight = num(meta.project_weight ?? meta.weight);
    if (weight !== null) lines.push({ label: 'معامل المشروع', value: `×${weight.toFixed(2)}`, ltr: true });
    const qiMult = num(meta.qi_multiplier ?? meta.elixir_multiplier);
    if (qiMult !== null && qiMult > 1) {
      lines.push({ label: 'مضاعف جرعة/إكسير', value: `×${qiMult.toFixed(2)}`, ltr: true, tone: 'gold' });
    }
    const dhPct = num(meta.dao_heart_bonus_pct);
    if (dhPct !== null && dhPct > 0) {
      lines.push({ label: 'بونص قلب الداو', value: `+${dhPct.toFixed(2)}%`, ltr: true, tone: 'jade' });
    }
    const iwQiPct = num(meta.inner_world_qi_bonus_pct);
    if (iwQiPct !== null && iwQiPct > 0) {
      lines.push({ label: 'بونص العالم الداخلي (تشي)', value: `+${iwQiPct.toFixed(2)}%`, ltr: true, tone: 'jade' });
    }
    const iwStPct = num(meta.inner_world_stone_bonus_pct);
    if (iwStPct !== null && iwStPct > 0) {
      lines.push({ label: 'بونص العالم الداخلي (أحجار)', value: `+${iwStPct.toFixed(2)}%`, ltr: true, tone: 'gold' });
    }
    const buffExtra = num(meta.session_extra_qi ?? meta.timed_extra_qi ?? meta.buff_extra_qi);
    if (buffExtra !== null && buffExtra > 0) {
      lines.push({ label: 'تشي إضافي من التأثيرات', value: `+${formatNumber(buffExtra)} Qi`, ltr: true, tone: 'gold' });
    }
    const blockKey = str(meta.block_key);
    if (blockKey) lines.push({ label: 'معرّف الكتلة', value: blockKey, ltr: true });
  } else if (item.source === 'shop' || item.source === 'novel_gate') {
    const itemId = str(meta.item_id ?? meta.itemId ?? meta.bundle_id);
    if (itemId) lines.push({ label: 'العنصر', value: itemId, ltr: true });
    if (meta.inventory_use === true || meta.inventory_use === 'true') {
      lines.push({ label: 'طريقة التفعيل', value: 'تفعيل من المخزن الشخصي (بدون خصم أحجار)', tone: 'jade' });
    } else if (meta.mode === 'store') {
      lines.push({ label: 'طريقة الشراء', value: 'شراء للتخزين في المخزن الشخصي', tone: 'gold' });
    }
    const chapter = num(meta.chapter_id ?? meta.chapter_number);
    if (chapter !== null) lines.push({ label: 'رقم الفصل', value: `#${chapter}`, ltr: true, tone: 'gold' });
    const surcharge = num(meta.debt_surcharge);
    if (surcharge !== null && surcharge > 0) {
      lines.push({ label: 'رسوم الاستدانة', value: `${formatNumber(surcharge)} حجر`, ltr: true, tone: 'crimson' });
    }
    const realmGap = num(meta.realm_gap);
    if (realmGap !== null) {
      lines.push({ label: 'فجوة المرتبة وقت التسوية', value: `${formatNumber(realmGap)} Qi`, ltr: true });
    }
  } else if (item.source === 'tribulation') {
    const reqMin = num(meta.required_minutes);
    const actMin = num(meta.actual_minutes);
    if (reqMin !== null && actMin !== null) {
      lines.push({ label: 'الدقائق المسجّلة / المطلوبة', value: `${actMin}/${reqMin} دقيقة`, ltr: true, tone: 'crimson' });
    }
    if (meta.ward_applied === true) {
      lines.push({ label: 'درع الحماية', value: 'تم تخفيف العقوبة بتعويذة الحماية', tone: 'jade' });
    }
  } else if (item.source === 'mohasba') {
    const deed = str(meta.action_title ?? meta.deed_title ?? meta.action_id);
    if (deed) lines.push({ label: 'العمل في محاسبة', value: deed });
    const pct = num(meta.percentage ?? meta.completion_pct);
    if (pct !== null) lines.push({ label: 'نسبة الإنجاز', value: `${pct}%`, ltr: true, tone: 'jade' });
  } else if (item.source === 'timestripe') {
    const horizon = str(meta.horizon);
    if (horizon) lines.push({ label: 'الأفق الزمني', value: horizon, ltr: true });
  } else if (item.source === 'sect') {
    const mission = str(meta.mission_key ?? meta.mission_id);
    if (mission) lines.push({ label: 'مهمة الطائفة', value: mission, ltr: true });
  } else if (item.source === 'manual') {
    if (item.is_voided) lines.push({ label: 'الحالة', value: 'تم إلغاء هذا القيد بقيد عكسي', tone: 'crimson' });
    const mins = num(meta.duration_minutes);
    if (mins !== null) lines.push({ label: 'المدة اليدوية', value: `${mins} دقيقة`, ltr: true });
  }

  if (lines.length === 0) {
    lines.push({
      label: 'نوع القيد',
      value: item.kind ?? 'قيد سجل',
      ltr: true,
    });
  }
  return lines;
}

export function describeBreakthroughImpact(bt: LedgerBreakthroughBanner): string {
  if (bt.from_gap > 0 && bt.to_gap > 0 && bt.to_gap !== bt.from_gap) {
    const pct = Math.round(((bt.to_gap - bt.from_gap) / bt.from_gap) * 1000) / 10;
    return `ارتفعت فجوة المرتبة من ${formatNumber(bt.from_gap)} إلى ${formatNumber(bt.to_gap)} Qi (+${pct}%) — فتطوّرت مكافآت المتجر وأختام الصمود تلقائياً.`;
  }
  return `بلغت مرتبة ${bt.realm_name_ar} — استمرت المكافآت النسبية متوافقة مع مرتبتك.`;
}

function emptyDaySummary(date: string): LedgerDaySummary {
  return {
    effective_date: date,
    qi_in: 0,
    qi_out: 0,
    qi_net: 0,
    stones_in: 0,
    stones_out: 0,
    stones_net: 0,
    essence_net: 0,
    contribution_net: 0,
    credits_net: 0,
    focus_seconds: 0,
    entry_count: 0,
    prev_day_date: null,
    prev_day_qi_net: null,
    qi_delta_pct_vs_prev: null,
    has_breakthrough: false,
  };
}

export function itemLocalDay(item: LedgerFeedItem): string {
  if (item.effective_date && /^\d{4}-\d{2}-\d{2}$/.test(item.effective_date)) {
    return item.effective_date;
  }
  return item.created_at.slice(0, 10);
}

export function groupLedgerByDay(
  items: readonly LedgerFeedItem[],
  breakthroughs: readonly LedgerBreakthroughBanner[],
  daySummaries: readonly LedgerDaySummary[]
): LedgerDayBucket[] {
  const summaryByDate = new Map<string, LedgerDaySummary>();
  for (const s of daySummaries) summaryByDate.set(s.effective_date, s);

  const itemsByDate = new Map<string, LedgerFeedItem[]>();
  const seenItemKeys = new Set<string>();
  for (const item of items) {
    const key = `${item.entry_type}:${item.id}`;
    if (seenItemKeys.has(key)) continue;
    seenItemKeys.add(key);
    const d = itemLocalDay(item);
    const arr = itemsByDate.get(d);
    if (arr) arr.push(item);
    else itemsByDate.set(d, [item]);
  }

  const btByDate = new Map<string, LedgerBreakthroughBanner[]>();
  for (const bt of breakthroughs) {
    const arr = btByDate.get(bt.local_date);
    if (arr) arr.push(bt);
    else btByDate.set(bt.local_date, [bt]);
  }

  const allDates = new Set<string>([...itemsByDate.keys(), ...btByDate.keys()]);
  return Array.from(allDates)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((date) => {
      const dayItems = itemsByDate.get(date) ?? [];
      const dayBts = btByDate.get(date) ?? [];
      const summary =
        summaryByDate.get(date) ??
        dayItems.reduce<LedgerDaySummary>((acc, it) => {
          const q = it.qi_delta ?? 0;
          const st = it.stone_delta ?? 0;
          acc.qi_in += Math.max(0, q);
          acc.qi_out += Math.max(0, -q);
          acc.qi_net += q;
          acc.stones_in += Math.max(0, st);
          acc.stones_out += Math.max(0, -st);
          acc.stones_net += st;
          acc.essence_net += it.essence_delta ?? 0;
          acc.contribution_net += (it.contribution_delta ?? 0) - (it.committed_delta ?? 0);
          acc.credits_net += it.credit_delta ?? 0;
          if (it.kind === 'earn' && !it.is_voided) acc.focus_seconds += it.duration_seconds ?? 0;
          acc.entry_count += 1;
          acc.has_breakthrough = dayBts.length > 0;
          return acc;
        }, { ...emptyDaySummary(date), has_breakthrough: dayBts.length > 0 });
      return {
        date,
        items: dayItems,
        breakthroughs: dayBts,
        summary,
      };
    });
}
