'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconAlert, IconClock, IconShield, IconX } from '@/client/components/icons';
import { useCultivationData } from '@/client/store/cultivation-provider';
import type { SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
  onFinalizeGate: () => Promise<void>;
  saving: boolean;
}

export function SettingsGateEconomySection({
  draft,
  updateDraft,
  onFinalizeGate,
  saving,
}: Props) {
  const { data, refreshBootstrap, pushToast, isOffline } = useCultivationData();
  const [cancellingKey, setCancellingKey] = useState<string | null>(null);

  if (!data) return null;

  const { accountState, pendingCoolingOff } = data;

  async function cancelPending(settingKey: string) {
    if (cancellingKey || isOffline) return;
    setCancellingKey(settingKey);
    try {
      await apiFetchJson(`/api/settings/cooling-off/${encodeURIComponent(settingKey)}`, {
        method: 'DELETE',
      });
      pushToast('تم إلغاء التغيير المعلّق بنجاح', 'info');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إلغاء التغيير المعلّق', 'danger');
    } finally {
      setCancellingKey(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Persistent Gate Initialization Card (Visible ONLY while gate_initialized === false) */}
      {!accountState.gate_initialized ? (
        <section
          className="rounded-2xl border p-5"
          style={{
            background: 'var(--gold-wash)',
            borderColor: 'var(--gold-border)',
          }}
        >
          <div className="flex items-start gap-3">
            <IconShield size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--gold)' }} />
            <div className="min-w-0 flex-1">
              <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
                تهيئة بوابة الرواية لأول مرة (بدون فترة انتظار 24 ساعة)
              </h3>
              <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                اضبط الآن آخر فصل قرأته مسبقاً وأسعار الباقات كما تحب. بعد الضغط على زر الاعتماد
                أدناه، يُقفل هذا الإعداد الأولي نهائياً وتدخل أي تعديلات اقتصادية لاحقة تُسهّل
                الاقتصاد في فترة تهدئة 24 ساعة تلقائياً لحماية الانضباط.
              </p>
              <button
                type="button"
                disabled={saving || isOffline}
                onClick={onFinalizeGate}
                className="tap-target mt-3 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                {saving ? 'جارٍ الاعتماد...' : 'اعتماد وإغلاق التهيئة الأولى للبوابة'}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Pending 24h Cooling-Off Queue */}
      {pendingCoolingOff.length > 0 ? (
        <section
          className="space-y-3 rounded-2xl border p-5"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
          }}
        >
          <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            <IconClock size={17} style={{ color: 'var(--crimson-text)' }} />
            <span>
              تغييرات اقتصادية في فترة التهدئة (24 ساعة) — <bdi dir="ltr">{pendingCoolingOff.length}</bdi>
            </span>
          </div>
          <div className="space-y-2">
            {pendingCoolingOff.map((p) => (
              <div
                key={p.setting_key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
              >
                <div className="min-w-0">
                  <div className="font-bold" style={{ color: 'var(--ink)' }}>
                    <bdi dir="ltr">{p.setting_key}</bdi>
                  </div>
                  <div className="mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                    <bdi dir="ltr">
                      {JSON.stringify(p.previous_value)} → {JSON.stringify(p.proposed_value)}
                    </bdi>
                  </div>
                  <div className="mt-0.5 text-[11px]" style={{ color: 'var(--gold)' }}>
                    يدخل حيّز التنفيذ:{' '}
                    <bdi dir="ltr">
                      {new Date(p.effective_at).toLocaleString('ar-EG-u-nu-latn', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </bdi>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={cancellingKey !== null || isOffline}
                  onClick={() => cancelPending(p.setting_key)}
                  className="tap-target inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--crimson-border)',
                    background: 'var(--crimson-wash)',
                    color: 'var(--crimson-text)',
                  }}
                >
                  <IconX size={14} />
                  <span>إلغاء التغيير</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Economy & Gate Settings */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            بوابة الرواية واقتصاد الصقل
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            التعديلات التي تشدد القواعد تُطبّق فوراً؛ أما التعديلات التي تخفف الأسعار أو تزيد المكافآت
            فتنتظر 24 ساعة بعد تهيئة البوابة.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="gate-slug" className="mb-1 block text-xs font-semibold">
              معرّف الرواية (<bdi dir="ltr">novel_slug</bdi>)
            </label>
            <input
              id="gate-slug"
              dir="ltr"
              value={draft.novel_gate.novel_slug}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  novel_gate: { ...p.novel_gate, novel_slug: e.target.value },
                }))
              }
              className="tap-target w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="gate-grand" className="mb-1 block text-xs font-semibold">
              مفتوح تلقائياً حتى الفصل
            </label>
            <input
              id="gate-grand"
              type="number"
              min={0}
              max={10000}
              value={draft.novel_gate.grandfathered_until_chapter}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  novel_gate: {
                    ...p.novel_gate,
                    grandfathered_until_chapter: Math.max(0, Number(e.target.value) || 0),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="manual-cap" className="mb-1 block text-xs font-semibold">
              حد الأحجار اليدوية اليومي
            </label>
            <input
              id="manual-cap"
              type="number"
              min={0}
              max={200}
              value={draft.manual.daily_stone_cap}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  manual: {
                    ...p.manual,
                    daily_stone_cap: Math.max(0, Number(e.target.value) || 0),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="gate-p1" className="mb-1 block text-xs font-semibold">
              سعر الفصل المفرد (أحجار)
            </label>
            <input
              id="gate-p1"
              type="number"
              min={1}
              max={200}
              value={draft.novel_gate.single_chapter_cost}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  novel_gate: {
                    ...p.novel_gate,
                    single_chapter_cost: Math.max(1, Number(e.target.value) || 1),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="gate-p5" className="mb-1 block text-xs font-semibold">
              سعر باقة 5 فصول (أحجار)
            </label>
            <input
              id="gate-p5"
              type="number"
              min={1}
              max={1000}
              value={draft.novel_gate.bundle_5_cost}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  novel_gate: {
                    ...p.novel_gate,
                    bundle_5_cost: Math.max(1, Number(e.target.value) || 1),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="gate-p10" className="mb-1 block text-xs font-semibold">
              سعر باقة 10 فصول (أحجار)
            </label>
            <input
              id="gate-p10"
              type="number"
              min={1}
              max={2000}
              value={draft.novel_gate.bundle_10_cost}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  novel_gate: {
                    ...p.novel_gate,
                    bundle_10_cost: Math.max(1, Number(e.target.value) || 1),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>
        </div>

        {/* Emergency Borrowing & Anti-Paralysis Rules */}
        <div
          className="space-y-3 rounded-xl border p-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                وضع الاستدانة الطارئة وفك شلل السداد
              </div>
              <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
                يتيح فتح فصول فردية فقط بالسالب مع ضريبة استعجال؛ توسيع الحدود يخضع لتهدئة 24 ساعة.
              </p>
            </div>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={draft.novel_gate.debt_enabled ?? true}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    novel_gate: { ...p.novel_gate, debt_enabled: e.target.checked },
                  }))
                }
                className="h-5 w-5 accent-[var(--jade)]"
              />
              <span>تفعيل الاستدانة</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="debt-max" className="mb-1 block text-xs font-semibold">
                سقف الدين الكلي (أحجار)
              </label>
              <input
                id="debt-max"
                type="number"
                min={0}
                max={2000}
                value={draft.novel_gate.debt_max_total ?? 240}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    novel_gate: {
                      ...p.novel_gate,
                      debt_max_total: Math.max(0, Math.min(2000, Number(e.target.value) || 0)),
                    },
                  }))
                }
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>

            <div>
              <label htmlFor="debt-daily" className="mb-1 block text-xs font-semibold">
                الحد اليومي للاستدانة (أحجار)
              </label>
              <input
                id="debt-daily"
                type="number"
                min={0}
                max={500}
                value={draft.novel_gate.debt_daily_limit ?? 80}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    novel_gate: {
                      ...p.novel_gate,
                      debt_daily_limit: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                    },
                  }))
                }
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>

            <div>
              <label htmlFor="debt-surcharge" className="mb-1 block text-xs font-semibold">
                ضريبة الاستعجال (%)
              </label>
              <input
                id="debt-surcharge"
                type="number"
                min={0}
                max={100}
                value={draft.novel_gate.debt_surcharge_pct ?? 20}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    novel_gate: {
                      ...p.novel_gate,
                      debt_surcharge_pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    },
                  }))
                }
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>

            <div>
              <label htmlFor="debt-warmup" className="mb-1 block text-xs font-semibold">
                دقائق تذكرة الإحماء أثناء الدين
              </label>
              <input
                id="debt-warmup"
                type="number"
                min={5}
                max={180}
                value={draft.novel_gate.debt_warmup_minutes ?? 30}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    novel_gate: {
                      ...p.novel_gate,
                      debt_warmup_minutes: Math.max(5, Math.min(180, Number(e.target.value) || 30)),
                    },
                  }))
                }
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Progression & Breakthrough Gate */}
        <div
          className="grid grid-cols-1 gap-4 rounded-xl border p-4 sm:grid-cols-2"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <div>
            <label htmlFor="prog-scale" className="mb-1 block text-xs font-semibold">
              معامل وتيرة المراتب (<bdi dir="ltr">0.50 – 3.00</bdi>)
            </label>
            <input
              id="prog-scale"
              type="number"
              step="0.05"
              min={0.5}
              max={3}
              value={draft.progression.realm_pacing_scale}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  progression: {
                    ...p.progression,
                    realm_pacing_scale: Math.max(0.5, Math.min(3, Number(e.target.value) || 1)),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <div>
            <label htmlFor="prog-dao-min" className="mb-1 block text-xs font-semibold">
              الحد الأدنى لقلب الداو عند الاختراق (0–100)
            </label>
            <input
              id="prog-dao-min"
              type="number"
              min={0}
              max={100}
              value={draft.progression.min_breakthrough_dao_heart}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  progression: {
                    ...p.progression,
                    min_breakthrough_dao_heart: Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 0)
                    ),
                  },
                }))
              }
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-sm sm:col-span-2">
            <span>اشتراط بلوغ الحد الأدنى لقلب الداو قبل اختراق المرتبة</span>
            <input
              type="checkbox"
              checked={draft.progression.require_dao_heart_for_breakthrough}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  progression: {
                    ...p.progression,
                    require_dao_heart_for_breakthrough: e.target.checked,
                  },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
          </label>
        </div>

        <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
          <IconAlert size={14} className="mt-0.5 shrink-0" />
          <span>تذكير: الأسعار التنازلية (سعر الوحدة في باقة 10 ≤ باقة 5 ≤ المفرد) مطلوبة لصحة الحفظ.</span>
        </div>
      </section>
    </div>
  );
}
