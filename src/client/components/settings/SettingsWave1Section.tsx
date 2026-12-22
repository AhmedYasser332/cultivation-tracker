'use client';

import { PAVILION_CATALOG } from '@/domain/pavilion';
import type { SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
}

const WEEKDAYS_AR: Array<{ dow: number; label: string }> = [
  { dow: 6, label: 'السبت' },
  { dow: 0, label: 'الأحد' },
  { dow: 1, label: 'الإثنين' },
  { dow: 2, label: 'الثلاثاء' },
  { dow: 3, label: 'الأربعاء' },
  { dow: 4, label: 'الخميس' },
  { dow: 5, label: 'الجمعة' },
];

export function SettingsWave1Section({ draft, updateDraft }: Props) {
  const inputStyle = {
    background: 'var(--surface)',
    borderColor: 'var(--hairline-strong)',
    color: 'var(--ink)',
  };

  function toggleRestDay(dow: number) {
    updateDraft((p) => {
      const exists = p.tribulation.rest_days.includes(dow);
      if (!exists && p.tribulation.rest_days.length >= 6) {
        return p;
      }
      const next = exists
        ? p.tribulation.rest_days.filter((d) => d !== dow)
        : [...p.tribulation.rest_days, dow].sort((a, b) => a - b);
      return { ...p, tribulation: { ...p.tribulation, rest_days: next } };
    });
  }

  return (
    <div className="space-y-5">
      {/* 1. Sect Hall Settings */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            إعدادات قاعة الطائفة والمهام
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            رفع مكافآت الأحجار الروحية لمهام الطائفة يخضع لفترة التهدئة (24 ساعة) بعد تهيئة البوابة.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="sect-name" className="mb-1 block text-xs font-semibold">
              اسم الطائفة
            </label>
            <input
              id="sect-name"
              maxLength={80}
              value={draft.sect.name}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, sect: { ...p.sect, name: e.target.value } }))
              }
              className="tap-target w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="sect-d-qi" className="mb-1 block text-xs font-semibold">
              تشي المهمة اليومية
            </label>
            <input
              id="sect-d-qi"
              type="number"
              min={0}
              max={500}
              value={draft.sect.daily_qi_bonus}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  sect: {
                    ...p.sect,
                    daily_qi_bonus: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="sect-d-stones" className="mb-1 block text-xs font-semibold">
              أحجار المهمة اليومية (افتراضي 0)
            </label>
            <input
              id="sect-d-stones"
              type="number"
              min={0}
              max={50}
              value={draft.sect.daily_stones_reward}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  sect: {
                    ...p.sect,
                    daily_stones_reward: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="sect-w-stones" className="mb-1 block text-xs font-semibold">
              أحجار التكليف الأسبوعي
            </label>
            <input
              id="sect-w-stones"
              type="number"
              min={0}
              max={200}
              value={draft.sect.weekly_stones_reward}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  sect: {
                    ...p.sect,
                    weekly_stones_reward: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="sect-heavy-w" className="mb-1 block text-xs font-semibold">
              وزن المشروع الثقيل لمهمة الطائفة (1.0–3.0)
            </label>
            <input
              id="sect-heavy-w"
              type="number"
              step="0.1"
              min={1}
              max={3}
              value={draft.sect.heavy_project_min_weight ?? 2}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  sect: {
                    ...p.sect,
                    heavy_project_min_weight: Math.max(1, Math.min(3, Number(e.target.value) || 2)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>
        </div>
      </section>

      {/* 2. Daily Focus Tribulation Settings */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              محنة التقصير اليومية (نظام العقوبة)
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              تُقيّم تلقائياً على اليوم المنتهي فقط وبشكل متدرج — بدون هبوط مستوى وبدون دَين أحجار سالب.
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={draft.tribulation.enabled}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  tribulation: { ...p.tribulation, enabled: e.target.checked },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
            <span>تفعيل المحنة</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="trib-min" className="mb-1 block text-xs font-semibold">
              الحد اليومي (دقائق Toggl)
            </label>
            <input
              id="trib-min"
              type="number"
              min={15}
              max={480}
              value={draft.tribulation.daily_min_minutes}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  tribulation: {
                    ...p.tribulation,
                    daily_min_minutes: Math.max(15, Math.min(480, Number(e.target.value) || 120)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="trib-stones" className="mb-1 block text-xs font-semibold">
              أقصى خصم أحجار
            </label>
            <input
              id="trib-stones"
              type="number"
              min={0}
              max={100}
              value={draft.tribulation.max_stone_penalty}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  tribulation: {
                    ...p.tribulation,
                    max_stone_penalty: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="trib-qi" className="mb-1 block text-xs font-semibold">
              أقصى خصم تشي (Qi)
            </label>
            <input
              id="trib-qi"
              type="number"
              min={0}
              max={500}
              value={draft.tribulation.max_qi_penalty}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  tribulation: {
                    ...p.tribulation,
                    max_qi_penalty: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="trib-dh" className="mb-1 block text-xs font-semibold">
              أقصى شائبة قلب الداو
            </label>
            <input
              id="trib-dh"
              type="number"
              min={0}
              max={30}
              value={draft.tribulation.max_dao_heart_debuff}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  tribulation: {
                    ...p.tribulation,
                    max_dao_heart_debuff: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
            أيام الراحة الأسبوعية المعفاة من المحنة
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS_AR.map((d) => {
              const active = draft.tribulation.rest_days.includes(d.dow);
              return (
                <button
                  key={d.dow}
                  type="button"
                  aria-pressed={active}
                  data-active={active ? 'true' : undefined}
                  onClick={() => toggleRestDay(d.dow)}
                  className="ct-chip-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Cultivation Pavilion Price & Enable Overrides */}
      <section
        className="space-y-3 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              أسعار وتفعيل كنوز خزانة الطائفة
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              تخصيص أسعار الأحجار أو تعطيل أي كنز من الـ 10 كنوز في المتجر
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={draft.pavilion.enabled}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  pavilion: { ...p.pavilion, enabled: e.target.checked },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
            <span>تفعيل الخزانة</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pav-elixir-cap" className="mb-1 block text-xs font-semibold">
              سقف مكافأة إكسير الميريديان (+Qi لكل خلوة: 50–1000)
            </label>
            <input
              id="pav-elixir-cap"
              type="number"
              min={50}
              max={1000}
              value={draft.pavilion.meridian_elixir_qi_cap ?? 250}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  pavilion: {
                    ...p.pavilion,
                    meridian_elixir_qi_cap: Math.max(50, Math.min(1000, Number(e.target.value) || 250)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {PAVILION_CATALOG.map((item) => {
            const override = draft.pavilion.items?.[item.id];
            const itemEnabled = override ? override.enabled : true;
            const itemCost = override ? override.cost_stones : item.defaultCostStones;
            const masterDisabled = !draft.pavilion.enabled;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--hairline)',
                  opacity: masterDisabled ? 0.55 : 1,
                }}
              >
                <label className="flex min-w-0 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={masterDisabled}
                    checked={itemEnabled}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        pavilion: {
                          ...p.pavilion,
                          items: {
                            ...p.pavilion.items,
                            [item.id]: { enabled: e.target.checked, cost_stones: itemCost },
                          },
                        },
                      }))
                    }
                    className="h-4 w-4 accent-[var(--jade)]"
                  />
                  <span className="truncate font-semibold" style={{ color: 'var(--ink)' }}>
                    {item.nameAr}
                  </span>
                </label>
                <div className="flex shrink-0 items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    disabled={masterDisabled}
                    aria-label={`سعر ${item.nameAr}`}
                    value={itemCost}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        pavilion: {
                          ...p.pavilion,
                          items: {
                            ...p.pavilion.items,
                            [item.id]: {
                              enabled: itemEnabled,
                              cost_stones: Math.max(1, Math.min(10_000, Number(e.target.value) || 1)),
                            },
                          },
                        },
                      }))
                    }
                    className="tap-target tabular w-16 rounded-lg border px-2 text-xs disabled:opacity-50"
                    style={{
                      background: 'var(--surface-lift)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink)',
                    }}
                  />
                  <span style={{ color: 'var(--ink-muted)' }}>حجر</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Inner World & Foundation Gate Settings */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              إعدادات العالم الداخلي وبوابات التأسيس
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              التحكم في بوابة ألوان الناشئ (الرتبة 23) وإمكانية الخالد (الرتبة 33) وتكلفة إعادة صقل الأساس بجوهر العالم
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={draft.inner_world.foundation_gates_enabled}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  inner_world: {
                    ...p.inner_world,
                    foundation_gates_enabled: e.target.checked,
                  },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
            <span>تفعيل بوابات السقف</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="iw-refine-fledgling" className="mb-1 block text-xs font-semibold">
              تكلفة إعادة صقل لون الناشئ (جوهر / درجة: 50–1000)
            </label>
            <input
              id="iw-refine-fledgling"
              type="number"
              min={50}
              max={1000}
              value={draft.inner_world.refine_cost_per_delta_fledgling}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  inner_world: {
                    ...p.inner_world,
                    refine_cost_per_delta_fledgling: Math.max(
                      50,
                      Math.min(1000, Number(e.target.value) || 150)
                    ),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="iw-refine-immortal" className="mb-1 block text-xs font-semibold">
              تكلفة إعادة صقل إمكانية الخالد (جوهر / درجة: 100–2000)
            </label>
            <input
              id="iw-refine-immortal"
              type="number"
              min={100}
              max={2000}
              value={draft.inner_world.refine_cost_per_delta_immortal}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  inner_world: {
                    ...p.inner_world,
                    refine_cost_per_delta_immortal: Math.max(
                      100,
                      Math.min(2000, Number(e.target.value) || 250)
                    ),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={inputStyle}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
