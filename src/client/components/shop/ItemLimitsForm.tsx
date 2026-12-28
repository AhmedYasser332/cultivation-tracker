'use client';

import type { ShopCurrency, ShopVersion } from '@/domain/shop/model';
import { packSize } from '@/domain/shop/effects';

interface Props {
  itemId: string;
  draft: ShopVersion;
  packGateCost: string;
  onPackGateCostChange: (val: string) => void;
  onChange: (patch: Partial<ShopVersion>) => void;
}

const inputCls = 'tap-target tabular w-full rounded-xl border px-3 py-2 text-sm';
const inputStyle = {
  background: 'var(--surface)',
  borderColor: 'var(--hairline-strong)',
  color: 'var(--ink)',
};

export function ItemLimitsForm({
  itemId,
  draft,
  packGateCost,
  onPackGateCostChange,
  onChange,
}: Props) {
  const nPack = packSize(itemId);
  const isPack = nPack > 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-xs">
          <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
            عملة الشراء
          </span>
          <select
            value={draft.currency}
            disabled={isPack}
            onChange={(e) => onChange({ currency: e.target.value as ShopCurrency })}
            className={inputCls}
            style={inputStyle}
          >
            <option value="stones">أحجار روحية (S)</option>
            <option value="sect_contribution">مساهمة الطائفة (C)</option>
            <option value="world_essence">جوهر العالم (E)</option>
          </select>
        </label>

        {isPack ? (
          <label className="text-xs">
            <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
              سعر باقة البوابة (أحجار، 1–{nPack * 1000})
            </span>
            <input
              type="number"
              min={1}
              max={nPack * 1000}
              value={packGateCost}
              onChange={(e) => onPackGateCostChange(e.target.value)}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        ) : (
          <label className="text-xs">
            <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
              السعر (1–100000)
            </span>
            <input
              type="number"
              min={1}
              max={100000}
              value={draft.price ?? 10}
              onChange={(e) => {
                const v = Math.round(Number(e.target.value));
                onChange({ price: Number.isFinite(v) && v >= 1 ? Math.min(100000, v) : 1 });
              }}
              className={inputCls}
              style={inputStyle}
            />
          </label>
        )}
      </div>

      {draft.currency !== 'stones' ? (
        <p
          className="m-0 rounded-xl border px-3 py-2 text-[11px] leading-relaxed"
          style={{
            background: 'var(--gold-wash)',
            borderColor: 'var(--gold-border)',
            color: 'var(--ink-soft)',
          }}
        >
          حماية الاقتصاد: عملتا <strong>مساهمة الطائفة (C)</strong> و<strong>جوهر العالم (E)</strong> تقبلان فقط
          المكافآت الواقعية، مظاهر الـ 3D، لقب الداو، زيادة كثافة العالم، وخصومات المعالم/الأساس (ولا تتحولان أبداً إلى
          أحجار أو فصول).
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-xs">
          <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
            حد يومي (فارغ = بلا حد)
          </span>
          <input
            type="number"
            min={1}
            max={100}
            placeholder="بلا حد"
            value={draft.daily_limit ?? ''}
            onChange={(e) => {
              if (!e.target.value.trim()) return onChange({ daily_limit: null });
              const v = Math.round(Number(e.target.value));
              onChange({ daily_limit: Number.isFinite(v) ? Math.max(1, Math.min(100, v)) : null });
            }}
            className={inputCls}
            style={inputStyle}
          />
        </label>

        <label className="text-xs">
          <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
            حد أسبوعي (فارغ = بلا حد)
          </span>
          <input
            type="number"
            min={1}
            max={700}
            placeholder="بلا حد"
            value={draft.weekly_limit ?? ''}
            onChange={(e) => {
              if (!e.target.value.trim()) return onChange({ weekly_limit: null });
              const v = Math.round(Number(e.target.value));
              onChange({ weekly_limit: Number.isFinite(v) ? Math.max(1, Math.min(700, v)) : null });
            }}
            className={inputCls}
            style={inputStyle}
          />
        </label>

        <label className="text-xs">
          <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
            تهدئة (دقيقة)
          </span>
          <input
            type="number"
            min={0}
            max={43200}
            value={draft.cooldown_minutes}
            onChange={(e) => {
              const v = Math.round(Number(e.target.value));
              onChange({ cooldown_minutes: Number.isFinite(v) ? Math.max(0, Math.min(43200, v)) : 0 });
            }}
            className={inputCls}
            style={inputStyle}
          />
        </label>

        <label className="text-xs">
          <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
            أدنى مساهمة تراكمية
          </span>
          <input
            type="number"
            min={0}
            max={100000}
            value={draft.min_contribution}
            onChange={(e) => {
              const v = Math.round(Number(e.target.value));
              onChange({ min_contribution: Number.isFinite(v) ? Math.max(0, Math.min(100000, v)) : 0 });
            }}
            className={inputCls}
            style={inputStyle}
          />
        </label>
      </div>

      <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
          className="size-4 accent-[var(--jade)]"
        />
        <span>العنصر مفعّل ومتاح للشراء</span>
      </label>
    </div>
  );
}
