'use client';

import { IconAlert, IconClock, IconShield } from '@/client/components/icons';
import { formatNumber } from '@/domain/i18n/ar';
import type { ShopVersion } from '@/domain/shop/model';
import { splitChange } from '@/domain/shop/policy';
import { weeklyReservation } from '@/domain/shop/quote';
import { formatPct } from './shop-labels';

interface Props {
  before: ShopVersion | null;
  after: ShopVersion;
  shopLocked: boolean;
  gateCostChanged: boolean;
  gatePriceGuarded: boolean;
  gapQi: number | null;
  pacingScale: number;
}

const FIELD_LABELS: Record<string, string> = {
  title: 'الاسم',
  description: 'الوصف',
  currency: 'العملة',
  price: 'السعر',
  daily_limit: 'الحد اليومي',
  weekly_limit: 'الحد الأسبوعي',
  cooldown_minutes: 'مدة التهدئة',
  min_contribution: 'شرط المساهمة',
  enabled: 'التفعيل',
  effect_spec: 'التأثيرات والمكافأة',
};

export function CovenantDiff({
  before,
  after,
  shopLocked,
  gateCostChanged,
  gatePriceGuarded,
  gapQi,
  pacingScale,
}: Props) {
  const budget = weeklyReservation(after.effect_spec.effects, gapQi, pacingScale);
  let immediateKeys: string[] = [];
  let pendingKeys: string[] = [];
  let coupledSplit = false;

  if (before) {
    try {
      const split = splitChange(before, after, shopLocked, gatePriceGuarded);
      immediateKeys = Object.keys(split.immediate);
      pendingKeys = Object.keys(split.pending);
    } catch {
      coupledSplit = true;
      const splitNoGate = splitChange(before, after, shopLocked, false);
      immediateKeys = Object.keys(splitNoGate.immediate);
      pendingKeys = Object.keys(splitNoGate.pending);
    }
  } else if (shopLocked) {
    pendingKeys = ['إنشاء عنصر جديد'];
  }

  return (
    <div className="space-y-2 text-xs">
      {/* Weekly Qi Budget Preview */}
      {budget.reserved_bp > 0 || budget.reserved_qi > 0 ? (
        <div
          className="rounded-xl border px-3 py-2"
          style={{
            background: budget.eligible ? 'var(--surface)' : 'var(--crimson-wash)',
            borderColor: budget.eligible ? 'var(--hairline)' : 'var(--crimson-border)',
            color: budget.eligible ? 'var(--ink-soft)' : 'var(--crimson-text)',
          }}
        >
          حجز السقف الأسبوعي لكل شراء:{' '}
          <bdi dir="ltr" className="tabular font-bold">
            {formatPct(budget.reserved_bp)}
          </bdi>{' '}
          (<bdi dir="ltr" className="tabular font-bold">{formatNumber(budget.reserved_qi)} Qi</bdi>)
          {!budget.eligible ? ' — يتجاوز السقف الأسبوعي المسموح (25%)' : ''}
        </div>
      ) : null}

      {/* Coupled Pack Split Warning */}
      {coupledSplit ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border p-3"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--ink)',
          }}
        >
          <IconAlert size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
          <div>
            <strong>يلزم فصل تعديل سعر البوابة عن تعديل خصائص العنصر</strong>
            <p className="m-0 mt-1 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
              سعر البوابة يُجدول في قائمة البوابة وتعديلات العنصر تُجدول في المتجر — استخدم أحد زري الحفظ المنفصلين
              بالأسفل.
            </p>
          </div>
        </div>
      ) : null}

      {/* Covenant Immediate vs 24h Cooling Classification */}
      {(immediateKeys.length > 0 || pendingKeys.length > 0 || gateCostChanged) ? (
        <div
          className="space-y-1 rounded-xl border px-3 py-2.5"
          style={{
            background: pendingKeys.length > 0 || gatePriceGuarded ? 'var(--gold-wash)' : 'var(--jade-wash)',
            borderColor: pendingKeys.length > 0 || gatePriceGuarded ? 'var(--gold-border)' : 'var(--jade-border)',
            color: 'var(--ink)',
          }}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {pendingKeys.length > 0 || gatePriceGuarded ? (
              <IconClock size={14} style={{ color: 'var(--gold)' }} />
            ) : (
              <IconShield size={14} style={{ color: 'var(--jade)' }} />
            )}
            <span>تأثير قفل العهد على هذا التعديل</span>
          </div>
          {immediateKeys.length > 0 ? (
            <div className="text-[11px]">
              <strong>يُطبّق فوراً:</strong> {immediateKeys.map((k) => FIELD_LABELS[k] ?? k).join('، ')}
            </div>
          ) : null}
          {pendingKeys.length > 0 ? (
            <div className="text-[11px]">
              <strong>فترة تهدئة 24 ساعة:</strong> {pendingKeys.map((k) => FIELD_LABELS[k] ?? k).join('، ')}
            </div>
          ) : null}
          {gateCostChanged ? (
            <div className="text-[11px]">
              <strong>سعر البوابة:</strong>{' '}
              {gatePriceGuarded ? 'تخفيض محمي — يدخل تهدئة 24 ساعة في إعدادات البوابة' : 'يُطبّق فوراً'}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
