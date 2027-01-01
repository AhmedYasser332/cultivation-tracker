'use client';

import type { MohasbaActionMode, MohasbaActionRule } from '@/domain/types';
import {
  buildNextActionRule,
  MOHASBA_MODES,
  type GroupedMohasbaAction,
} from './mohasba-deeds-model';

interface Props {
  action: GroupedMohasbaAction;
  onUpdateRule: (actionId: string, nextRule: MohasbaActionRule) => void;
}

export function MohasbaDeedRow({ action, onUpdateRule }: Props) {
  const { rule } = action;
  const daoChecked =
    rule.mode === 'DAO_HEART_ONLY'
      ? true
      : rule.mode === 'OFF'
        ? false
        : rule.dao_heart_enabled;
  const daoLocked = rule.mode === 'DAO_HEART_ONLY' || rule.mode === 'OFF';
  const qiDisabled = rule.mode === 'OFF' || rule.mode === 'DAO_HEART_ONLY';
  const stonesDisabled = rule.mode !== 'QI_AND_STONES';

  return (
    <div className="grid grid-cols-1 gap-2.5 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_140px_76px_76px_72px] sm:items-center sm:gap-2 sm:py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
          {action.title}
        </span>
        {action.supportsPercentage && (
          <span
            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
            style={{ background: 'var(--surface-lift)', color: 'var(--ink-muted)' }}
          >
            يدعم النسبة %
          </span>
        )}
        {action.isArchived && (
          <span
            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            مؤرشف
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:contents">
        <div className="col-span-2 sm:col-span-1">
          <span className="mb-1 block text-[11px] sm:hidden" style={{ color: 'var(--ink-muted)' }}>
            الوضع
          </span>
          <select
            aria-label={`وضع ${action.title}`}
            value={rule.mode}
            onChange={(e) =>
              onUpdateRule(action.id, buildNextActionRule(rule, e.target.value as MohasbaActionMode))
            }
            className="tap-target w-full rounded-lg border px-2 text-xs"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            {MOHASBA_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1 block text-[11px] sm:hidden" style={{ color: 'var(--ink-muted)' }}>
            تشي (Qi)
          </span>
          <input
            type="number"
            aria-label={`تشي ${action.title}`}
            min={0}
            max={200}
            disabled={qiDisabled}
            value={qiDisabled ? 0 : rule.base_qi}
            onChange={(e) =>
              onUpdateRule(action.id, {
                ...rule,
                base_qi: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
              })
            }
            className="tap-target tabular w-full rounded-lg border px-2 text-xs disabled:opacity-40"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <div>
          <span className="mb-1 block text-[11px] sm:hidden" style={{ color: 'var(--ink-muted)' }}>
            أحجار
          </span>
          <input
            type="number"
            aria-label={`أحجار ${action.title}`}
            min={0}
            max={50}
            disabled={stonesDisabled}
            value={stonesDisabled ? 0 : rule.base_stones}
            onChange={(e) =>
              onUpdateRule(action.id, {
                ...rule,
                base_stones: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
              })
            }
            className="tap-target tabular w-full rounded-lg border px-2 text-xs disabled:opacity-40"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <label
          className="col-span-2 flex min-h-[44px] items-center justify-between gap-2 sm:col-span-1 sm:justify-center"
          title={
            rule.mode === 'DAO_HEART_ONLY'
              ? 'محسوب تلقائياً في قلب الداو ضمن هذا الوضع'
              : rule.mode === 'OFF'
                ? 'العمل معطّل بالكامل'
                : 'إشراك هذا العمل في حساب قلب الداو'
          }
        >
          <span className="text-xs sm:hidden" style={{ color: 'var(--ink-muted)' }}>
            محسوب في قلب الداو
          </span>
          <input
            type="checkbox"
            checked={daoChecked}
            disabled={daoLocked}
            onChange={(e) =>
              onUpdateRule(action.id, {
                ...rule,
                dao_heart_enabled: e.target.checked,
              })
            }
            className="h-5 w-5 accent-[var(--jade)] disabled:opacity-60"
          />
        </label>
      </div>
    </div>
  );
}
