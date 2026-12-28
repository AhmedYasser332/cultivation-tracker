'use client';

import { IconArrowUp, IconChevronDown, IconTrash } from '@/client/components/icons';
import { family, packSize } from '@/domain/shop/effects';
import type { GameEffect, ShopCurrency } from '@/domain/shop/model';
import { portion, scaledEssence } from '@/domain/shop/quote';
import {
  AURA_META,
  createDefaultEffect,
  describeEffectAr,
  EFFECT_KIND_OPTIONS,
  NON_STONE_ALLOWED_KINDS,
} from './shop-labels';

interface Props {
  index: number;
  total: number;
  effect: GameEffect;
  itemId: string;
  currency: ShopCurrency;
  usedFamilies: Set<string>;
  gapQi: number | null;
  landmarkLevels: readonly number[];
  onChange: (next: GameEffect) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

const inputCls = 'tap-target tabular w-full rounded-lg border px-2.5 py-1.5 text-xs';
const inputStyle = {
  background: 'var(--surface-lift)',
  borderColor: 'var(--hairline-strong)',
  color: 'var(--ink)',
};

function clampInt(raw: string, lo: number, hi: number, fallback: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

export function EffectRowEditor({
  index,
  total,
  effect,
  itemId,
  currency,
  usedFamilies,
  gapQi,
  landmarkLevels,
  onChange,
  onMove,
  onRemove,
}: Props) {
  const isPack = packSize(itemId) > 0;
  const isLockedPackCredit = isPack && effect.kind === 'grant_chapter_credits';
  const curFamily = family(effect.kind);
  const currencyIncompatible = currency !== 'stones' && !NON_STONE_ALLOWED_KINDS.has(effect.kind);

  const previewAmount = (() => {
    if (effect.kind === 'grant_qi_realm_gap_pct' && gapQi) return portion(gapQi, effect.bp, effect.floor);
    if (effect.kind === 'arm_session_qi_multiplier' && gapQi) return portion(gapQi, effect.cap_bp, effect.floor);
    if (effect.kind === 'arm_timed_qi_boost' && gapQi) return portion(gapQi, effect.cap_bp, effect.floor);
    if (effect.kind === 'arm_bottleneck_discount' && gapQi) return portion(gapQi, effect.bp, effect.floor);
    if (effect.kind === 'arm_qadaa' && gapQi) return portion(gapQi, effect.cap_bp, effect.floor);
    if (effect.kind === 'grant_world_essence_scaled') return scaledEssence(effect.base, landmarkLevels);
    return undefined;
  })();

  return (
    <div
      className="space-y-2.5 rounded-xl border p-3"
      style={{
        background: 'var(--surface)',
        borderColor: currencyIncompatible ? 'var(--crimson-border)' : 'var(--hairline)',
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`نوع التأثير ${index + 1}`}
          value={effect.kind}
          disabled={isLockedPackCredit}
          onChange={(e) => onChange(createDefaultEffect(e.target.value as GameEffect['kind']))}
          className="tap-target min-w-[200px] flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
          style={inputStyle}
        >
          {EFFECT_KIND_OPTIONS.map((opt) => {
            const optFamily = family(opt.kind);
            const taken = optFamily !== curFamily && usedFamilies.has(optFamily);
            const forbiddenPack = opt.kind === 'grant_chapter_credits' && !isPack;
            const forbiddenRelief = opt.kind === 'arm_emergency_relief' && itemId !== 'debt_relief';
            const forbiddenCurrency = currency !== 'stones' && opt.stonesOnly && opt.kind !== effect.kind;
            return (
              <option
                key={opt.kind}
                value={opt.kind}
                disabled={taken || forbiddenPack || forbiddenRelief || forbiddenCurrency}
              >
                {opt.labelAr}
                {opt.stonesOnly && currency !== 'stones' ? ' (للأحجار فقط)' : ''}
              </option>
            );
          })}
        </select>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label="تحريك للأعلى"
            className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border px-2 disabled:opacity-35"
          >
            <IconArrowUp size={14} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label="تحريك للأسفل"
            className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border px-2 disabled:opacity-35"
          >
            <IconChevronDown size={14} />
          </button>
          <button
            type="button"
            disabled={isLockedPackCredit}
            onClick={onRemove}
            aria-label="حذف التأثير"
            className="tap-target inline-flex items-center justify-center rounded-lg border px-2 disabled:opacity-35"
            style={{
              background: 'var(--crimson-wash)',
              borderColor: 'var(--crimson-border)',
              color: 'var(--crimson-text)',
            }}
          >
            <IconTrash size={14} />
          </button>
        </div>
      </div>

      {/* Parameter inputs by effect kind */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {'amount' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>
              المقدار ({effect.kind === 'arm_emergency_relief' ? '1–20' : effect.kind === 'grant_sect_contribution' ? '1–500' : '1–1000'})
            </span>
            <input
              type="number"
              min={1}
              max={effect.kind === 'arm_emergency_relief' ? 20 : effect.kind === 'grant_sect_contribution' ? 500 : 1000}
              value={effect.amount}
              onChange={(e) =>
                onChange({
                  ...effect,
                  amount: clampInt(
                    e.target.value,
                    1,
                    effect.kind === 'arm_emergency_relief' ? 20 : effect.kind === 'grant_sect_contribution' ? 500 : 1000,
                    effect.amount
                  ),
                } as GameEffect)
              }
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'base' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>أساس الجوهر (1–500)</span>
            <input
              type="number"
              min={1}
              max={500}
              value={effect.base}
              onChange={(e) => onChange({ ...effect, base: clampInt(e.target.value, 1, 500, effect.base) })}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'bp' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>النسبة (نقطة أساس bp، 100 = 1%)</span>
            <input
              type="number"
              min={effect.kind === 'arm_timed_qi_boost' ? 100 : 1}
              max={
                effect.kind === 'arm_timed_qi_boost' ||
                effect.kind === 'arm_tribulation_ward' ||
                effect.kind === 'arm_foundation_discount'
                  ? 5000
                  : effect.kind === 'arm_landmark_discount'
                    ? 3500
                    : effect.kind === 'grant_qi_realm_gap_pct'
                      ? 2500
                      : 1500
              }
              step={50}
              value={effect.bp}
              onChange={(e) => {
                const max =
                  effect.kind === 'arm_timed_qi_boost' ||
                  effect.kind === 'arm_tribulation_ward' ||
                  effect.kind === 'arm_foundation_discount'
                    ? 5000
                    : effect.kind === 'arm_landmark_discount'
                      ? 3500
                      : effect.kind === 'grant_qi_realm_gap_pct'
                        ? 2500
                        : 1500;
                const min = effect.kind === 'arm_timed_qi_boost' ? 100 : 1;
                onChange({ ...effect, bp: clampInt(e.target.value, min, max, effect.bp) } as GameEffect);
              }}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'mult_milli' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>المضاعف بالألف (1100–2000)</span>
            <input
              type="number"
              min={1100}
              max={2000}
              step={50}
              value={effect.mult_milli}
              onChange={(e) => onChange({ ...effect, mult_milli: clampInt(e.target.value, 1100, 2000, effect.mult_milli) })}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'charges' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>عدد الشحنات (1–3)</span>
            <input
              type="number"
              min={1}
              max={3}
              value={effect.charges}
              onChange={(e) => onChange({ ...effect, charges: clampInt(e.target.value, 1, 3, effect.charges) })}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'window' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>النافذة الزمنية</span>
            <select
              value={effect.window}
              onChange={(e) => onChange({ ...effect, window: e.target.value as 'any' | 'dawn' })}
              className={inputCls}
              style={inputStyle}
            >
              <option value="any">أي وقت</option>
              <option value="dawn">الفجر فقط (04:00–08:00)</option>
            </select>
          </label>
        ) : null}

        {'hours' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>المدة بالساعات (1–24)</span>
            <input
              type="number"
              min={1}
              max={24}
              value={effect.hours}
              onChange={(e) => onChange({ ...effect, hours: clampInt(e.target.value, 1, 24, effect.hours) })}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'cap_bp' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>سقف الفجوة (bp، 1–2500)</span>
            <input
              type="number"
              min={1}
              max={2500}
              step={50}
              value={effect.cap_bp}
              onChange={(e) => onChange({ ...effect, cap_bp: clampInt(e.target.value, 1, 2500, effect.cap_bp) } as GameEffect)}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'floor' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>الحد الأدنى (0–100 Qi)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={effect.floor}
              onChange={(e) => onChange({ ...effect, floor: clampInt(e.target.value, 0, 100, effect.floor) } as GameEffect)}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'heart' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>خفض شرط القلب (0–10)</span>
            <input
              type="number"
              min={0}
              max={10}
              value={effect.heart}
              onChange={(e) => onChange({ ...effect, heart: clampInt(e.target.value, 0, 10, effect.heart) })}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'points' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>
              النقاط ({effect.kind === 'heal_heart_strain' ? '1–25' : '1–20'})
            </span>
            <input
              type="number"
              min={1}
              max={effect.kind === 'heal_heart_strain' ? 25 : 20}
              value={effect.points}
              onChange={(e) =>
                onChange({
                  ...effect,
                  points: clampInt(e.target.value, 1, effect.kind === 'heal_heart_strain' ? 25 : 20, effect.points),
                } as GameEffect)
              }
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'clear' in effect ? (
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 pt-3 text-xs">
            <input
              type="checkbox"
              checked={effect.clear}
              onChange={(e) => onChange({ ...effect, clear: e.target.checked })}
              className="size-4 accent-[var(--jade)]"
            />
            <span>يمحو شائبة التقصير اليوم</span>
          </label>
        ) : null}

        {'minutes' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>
              الدقائق ({effect.kind === 'extend_micro_break_today' ? '1–30' : '1–60'})
            </span>
            <input
              type="number"
              min={1}
              max={effect.kind === 'extend_micro_break_today' ? 30 : 60}
              value={effect.minutes}
              onChange={(e) =>
                onChange({
                  ...effect,
                  minutes: clampInt(e.target.value, 1, effect.kind === 'extend_micro_break_today' ? 30 : 60, effect.minutes),
                } as GameEffect)
              }
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : null}

        {'code' in effect ? (
          <label className="text-[11px]">
            <span className="mb-1 block" style={{ color: 'var(--ink-muted)' }}>الهالة ثلاثية الأبعاد</span>
            <select
              value={effect.code}
              onChange={(e) => onChange({ ...effect, code: e.target.value as keyof typeof AURA_META })}
              className={inputCls}
              style={inputStyle}
            >
              {(Object.keys(AURA_META) as Array<keyof typeof AURA_META>).map((code) => (
                <option key={code} value={code}>
                  {AURA_META[code].titleAr}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span style={{ color: 'var(--jade)' }}>المعاينة: {describeEffectAr(effect, previewAmount)}</span>
        {currencyIncompatible ? (
          <span className="font-semibold" style={{ color: 'var(--crimson-text)' }}>
            هذا التأثير مسموح بعملة الأحجار الروحية (S) فقط
          </span>
        ) : null}
      </div>
    </div>
  );
}
