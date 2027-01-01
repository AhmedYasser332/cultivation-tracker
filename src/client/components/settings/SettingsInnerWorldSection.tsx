'use client';

import { useState } from 'react';
import { IconAlert, IconBook, IconShield } from '@/client/components/icons';
import { FoundationGuideDialog } from '@/client/components/inner-world/FoundationGuideDialog';
import { useCultivationData } from '@/client/store/cultivation-provider';
import { DEFAULT_INNER_WORLD_CONFIG } from '@/domain/defaults';
import { formatNumber } from '@/domain/i18n/ar';
import type { InnerWorldConfig, SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
}

interface NumberFieldSpec {
  id: string;
  labelAr: string;
  hintAr: string;
  min: number;
  max: number;
  value: number;
  fallback: number;
  onCommit: (next: number) => void;
}

function BoundedNumberInput({ spec }: { spec: NumberFieldSpec }) {
  const [text, setText] = useState<string | null>(null);
  const displayed = text !== null ? text : String(spec.value);

  function commit(raw: string) {
    if (raw.trim() === '') {
      setText(null);
      return;
    }
    const parsed = Number(raw);
    const safe = Number.isFinite(parsed)
      ? Math.max(spec.min, Math.min(spec.max, Math.round(parsed)))
      : spec.fallback;
    spec.onCommit(safe);
    setText(null);
  }

  return (
    <div>
      <label htmlFor={spec.id} className="mb-1 block text-xs font-semibold" style={{ color: 'var(--ink)' }}>
        {spec.labelAr}
      </label>
      <input
        id={spec.id}
        type="number"
        min={spec.min}
        max={spec.max}
        value={displayed}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          const n = Number(val);
          if (val !== '' && Number.isFinite(n) && n >= spec.min && n <= spec.max) {
            spec.onCommit(Math.round(n));
          }
        }}
        onBlur={(e) => commit(e.target.value)}
        className="tap-target tabular w-full rounded-xl border px-3 text-sm"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--hairline-strong)',
          color: 'var(--ink)',
        }}
      />
      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
        {spec.hintAr}
      </div>
    </div>
  );
}

export function SettingsInnerWorldSection({ draft, updateDraft }: Props) {
  const { data } = useCultivationData();
  const [guideOpen, setGuideOpen] = useState(false);

  const iw = draft.inner_world ?? DEFAULT_INNER_WORLD_CONFIG;
  const f = iw.foundation ?? DEFAULT_INNER_WORLD_CONFIG.foundation;
  const pendingIw = (data?.pendingCoolingOff ?? []).filter((p) =>
    p.setting_key.startsWith('inner_world.')
  );

  function patchIw(patch: Partial<InnerWorldConfig>) {
    updateDraft((prev) => ({
      ...prev,
      inner_world: {
        ...prev.inner_world,
        ...patch,
      },
    }));
  }

  function patchFoundation<K extends keyof InnerWorldConfig['foundation']>(
    key: K,
    value: InnerWorldConfig['foundation'][K]
  ) {
    updateDraft((prev) => ({
      ...prev,
      inner_world: {
        ...prev.inner_world,
        foundation: {
          ...prev.inner_world.foundation,
          [key]: value,
        },
      },
    }));
  }

  const refineFields: NumberFieldSpec[] = [
    {
      id: 'iw-refine-fledgling',
      labelAr: 'تكلفة إعادة صقل لون الناشئ (جوهر / درجة)',
      hintAr: 'النطاق المسموح: 10 – 5000 جوهر لكل درجة ترقية',
      min: 10,
      max: 5000,
      value: iw.refine_cost_per_delta_fledgling,
      fallback: DEFAULT_INNER_WORLD_CONFIG.refine_cost_per_delta_fledgling,
      onCommit: (v) => patchIw({ refine_cost_per_delta_fledgling: v }),
    },
    {
      id: 'iw-refine-immortal',
      labelAr: 'تكلفة إعادة صقل إمكانية الخالد (جوهر / درجة)',
      hintAr: 'النطاق المسموح: 10 – 10000 جوهر لكل درجة ترقية',
      min: 10,
      max: 10000,
      value: iw.refine_cost_per_delta_immortal,
      fallback: DEFAULT_INNER_WORLD_CONFIG.refine_cost_per_delta_immortal,
      onCommit: (v) => patchIw({ refine_cost_per_delta_immortal: v }),
    },
  ];

  const fledglingFields: NumberFieldSpec[] = [
    {
      id: 'iw-fledgling-pb',
      labelAr: 'أطول خلوة متصلة (حتى 3 نقاط لعمق الخلوة)',
      hintAr: 'دقيقة (60–480) — يمنح نقطتين عند 72% ونقطة عند 45%',
      min: 60,
      max: 480,
      value: f.fledgling_pb_minutes_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_pb_minutes_for_max,
      onCommit: (v) => patchFoundation('fledgling_pb_minutes_for_max', v),
    },
    {
      id: 'iw-fledgling-2h',
      labelAr: 'أو عدد خلوات ساعتين فأكثر (حتى 3 نقاط)',
      hintAr: 'جلسة (2–100) — يأخذ الأعلى بين أطول جلسة أو عدد الجلسات',
      min: 2,
      max: 100,
      value: f.fledgling_two_hour_blocks_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_two_hour_blocks_for_max,
      onCommit: (v) => patchFoundation('fledgling_two_hour_blocks_for_max', v),
    },
    {
      id: 'iw-fledgling-dh',
      labelAr: 'متوسط قلب الداو (7 أيام) للناشئ (حتى نقطتين)',
      hintAr: 'النسبة % (50–100) — يمنح نقطة واحدة عند أقل من الهدف بـ 12%',
      min: 50,
      max: 100,
      value: f.fledgling_dao_heart_avg_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_dao_heart_avg_for_max,
      onCommit: (v) => patchFoundation('fledgling_dao_heart_avg_for_max', v),
    },
    {
      id: 'iw-fledgling-lm',
      labelAr: 'مجموع مستويات معالم العالم الداخلي (حتى نقطتين)',
      hintAr: 'مستوى (1–30) — يمنح نقطة واحدة عند بلوغ نصف العدد',
      min: 1,
      max: 30,
      value: f.fledgling_landmark_levels_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_landmark_levels_for_max,
      onCommit: (v) => patchFoundation('fledgling_landmark_levels_for_max', v),
    },
    {
      id: 'iw-fledgling-surplus',
      labelAr: 'فائض التشي قبل رتبة 23 (نقطة تعويض اختيارية)',
      hintAr: 'Qi إضافي (0–50000) — يعوّض نقطة ناقصة حتى سقف 8/8',
      min: 0,
      max: 50000,
      value: f.fledgling_surplus_qi_bonus,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_surplus_qi_bonus,
      onCommit: (v) => patchFoundation('fledgling_surplus_qi_bonus', v),
    },
  ];

  const immortalFields: NumberFieldSpec[] = [
    {
      id: 'iw-immortal-pb',
      labelAr: 'أطول خلوة متصلة للخالد (حتى نقطتين)',
      hintAr: 'دقيقة (60–480) — يمنح نقطة واحدة عند 75% من الهدف',
      min: 60,
      max: 480,
      value: f.immortal_pb_minutes_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_pb_minutes_for_max,
      onCommit: (v) => patchFoundation('immortal_pb_minutes_for_max', v),
    },
    {
      id: 'iw-immortal-dh',
      labelAr: 'متوسط قلب الداو (7 أيام) للخالد (حتى نقطتين)',
      hintAr: 'النسبة % (50–100) — يمنح نقطة واحدة عند أقل من الهدف بـ 10%',
      min: 50,
      max: 100,
      value: f.immortal_dao_heart_avg_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_dao_heart_avg_for_max,
      onCommit: (v) => patchFoundation('immortal_dao_heart_avg_for_max', v),
    },
    {
      id: 'iw-immortal-lm',
      labelAr: 'مجموع مستويات المعالم للخالد (نقطة واحدة)',
      hintAr: 'مستوى (1–30) — إضافة إلى 7 أيام بلا محنة (نقطة) والأحمر الدموي (نقطتين)',
      min: 1,
      max: 30,
      value: f.immortal_landmark_levels_for_max,
      fallback: DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_landmark_levels_for_max,
      onCommit: (v) => patchFoundation('immortal_landmark_levels_for_max', v),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Gate Toggle */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-3"
          style={{ borderBottom: '1px solid var(--hairline)' }}
        >
          <div>
            <div className="flex items-center gap-2">
              <IconShield size={18} style={{ color: 'var(--gold)' }} />
              <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
                العالم الداخلي وبوابات التأسيس
              </h3>
            </div>
            <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
              تحكّم في بوابة ألوان الناشئ (رتبة 23) وإمكانية الخالد (رتبة 33)، ومعايير كل لون/درجة، وتكلفة إعادة صقل الأساس.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.innerWorld ? (
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
              >
                <IconBook size={14} style={{ color: 'var(--jade)' }} />
                <span>دليل الألوان والدرجات (معاينة حية)</span>
              </button>
            ) : null}

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold" style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)' }}>
              <input
                type="checkbox"
                checked={iw.foundation_gates_enabled}
                onChange={(e) => patchIw({ foundation_gates_enabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--jade)]"
              />
              <span>تفعيل بوابات السقف</span>
            </label>
          </div>
        </div>

        {/* Cooling-Off Explanation + Pending Items */}
        <div
          className="rounded-xl border px-3.5 py-2.5 text-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink-soft)' }}
        >
          ملاحظة الانضباط: تشديد الشروط أو رفع تكلفة إعادة الصقل يطبّق فوراً، أما تخفيفها أو تعطيل البوابات بعد التهيئة الأولى فيدخل فترة تهدئة 24 ساعة تلقائياً.
        </div>

        {pendingIw.length > 0 ? (
          <div
            className="space-y-2 rounded-xl border p-3.5 text-xs"
            style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)' }}
          >
            <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--gold)' }}>
              <IconAlert size={14} />
              <span>تعديلات تأسيس في فترة التهدئة (24 ساعة) — <bdi dir="ltr">{pendingIw.length}</bdi></span>
            </div>
            <ul className="m-0 list-disc space-y-1 ps-4 text-[11px]" style={{ color: 'var(--ink)' }}>
              {pendingIw.map((item) => (
                <li key={item.setting_key}>
                  <code dir="ltr" className="text-[11px]">{item.setting_key}</code>{' '}
                  ← <strong dir="ltr" className="tabular">{String(item.proposed_value)}</strong>{' '}
                  (يُفعّل عند <bdi dir="ltr">{new Date(item.effective_at).toLocaleString('ar-EG-u-nu-latn')}</bdi>)
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Re-refinement Costs */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {refineFields.map((spec) => (
            <BoundedNumberInput key={spec.id} spec={spec} />
          ))}
        </div>
      </section>

      {/* Fledgling 8-Color Thresholds */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="pb-2" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <h4 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            معايير طيف الناشئ (8 ألوان — رتبة 23)
          </h4>
          <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            كل ركن يمنح نقاطاً ترفع لونك من أحمر (1/8) حتى أحمر دموي (8/8) الذي يفتح طريق الخلود بالكامل.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fledglingFields.map((spec) => (
            <BoundedNumberInput key={spec.id} spec={spec} />
          ))}
        </div>
      </section>

      {/* Immortal 9-Tier Thresholds */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="pb-2" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <h4 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            معايير إمكانية الخالد (9 درجات — رتبة 33)
          </h4>
          <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            تحدد سقفك بعد مرتبة الخالد حتى مرتبة OPM (39). التكلفة الحالية لإعادة الصقل:{' '}
            <strong dir="ltr" className="tabular">{formatNumber(iw.refine_cost_per_delta_immortal)}</strong> جوهر/درجة.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {immortalFields.map((spec) => (
            <BoundedNumberInput key={spec.id} spec={spec} />
          ))}
        </div>
      </section>

      {data?.innerWorld ? (
        <FoundationGuideDialog
          key={`${data.accountState.current_realm_rank >= 33 ? 'immortal' : 'fledgling'}:${guideOpen ? 'open' : 'closed'}`}
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          innerWorld={data.innerWorld}
          rank={data.accountState.current_realm_rank}
          previewConfig={iw}
        />
      ) : null}
    </div>
  );
}
