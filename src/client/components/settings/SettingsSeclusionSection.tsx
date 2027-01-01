'use client';

import { SETTINGS_BOUNDS } from '@/domain/validation';

import { useMemo, useState } from 'react';
import { BASE_QI_PER_MIN, BASE_STONES_PER_MIN } from '@/domain/defaults';
import { formatDurationAr, formatNumber } from '@/domain/i18n/ar';
import { scoreManualFocusSession } from '@/domain/seclusion';
import type { SeclusionBracket, SeclusionContextRule, SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
  daoHeartBonusPct: number;
}

function describeBracketAr(b: SeclusionBracket): { label: string; range: string } {
  const { start_min: start, end_min: end } = b;
  if (start === 0 && end === 30) return { label: 'أول 30 دقيقة · إحماء', range: '0–30 د' };
  if (start === 30 && end === 60) return { label: 'النصف ساعة الثانية · دخول التركيز', range: '30–60 د' };
  if (start === 60 && end === 90) return { label: 'ساعة إلى ساعة ونصف · ترسيخ', range: '1–1.5 س' };
  if (start === 90 && end === 120) return { label: 'ساعة ونصف إلى ساعتين · عمق أول', range: '1.5–2 س' };
  if (start === 120 && end === 150) return { label: 'ساعتان إلى ساعتين ونصف · ثبات قوي', range: '2–2.5 س' };
  if (start === 150 && end === 180) return { label: 'ساعتان ونصف إلى 3 ساعات · خلوة راسخة', range: '2.5–3 س' };
  if (start === 180 && end === 210) return { label: '3 إلى 3.5 ساعات · تدفّق عالٍ', range: '3–3.5 س' };
  if (start === 210 && end === 240) return { label: '3.5 إلى 4 ساعات · ذروة الخلوة', range: '3.5–4 س' };
  if (start === 60 && end === 120) return { label: 'الساعة الثانية · تركيز عميق', range: '1–2 س' };
  if (start === 120 && end === 180) return { label: 'الساعة الثالثة · خلوة قوية', range: '2–3 س' };
  if (start === 180 && end === 240) return { label: 'الساعة الرابعة · ذروة الخلوة', range: '3–4 س' };
  if (end === null) {
    const hrs = Math.round((start / 60) * 10) / 10;
    return { label: `بعد ${hrs} ساعات · تهدئة للراحة`, range: `+${hrs} س` };
  }
  return { label: `من ${start} إلى ${end} دقيقة`, range: `${start}–${end} د` };
}

export function SettingsSeclusionSection({ draft, updateDraft, daoHeartBonusPct }: Props) {
  const [previewMin, setPreviewMin] = useState(90);

  const preview = useMemo(() => {
    return scoreManualFocusSession(previewMin, 1.0, draft, daoHeartBonusPct);
  }, [previewMin, draft, daoHeartBonusPct]);

  const effectiveQiMult =
    previewMin > 0 ? Math.round((preview.baseQi / (previewMin * BASE_QI_PER_MIN)) * 100) / 100 : 0;
  const effectiveStoneMult =
    previewMin > 0
      ? Math.round((preview.rawStones / (previewMin * BASE_STONES_PER_MIN)) * 100) / 100
      : 0;

  return (
    <section
      className="space-y-5 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          منحنى التركيز المتصاعد وقواعد الخلوة
        </h3>
        <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
          تُكافأ جلسات <bdi dir="ltr">Toggl</bdi> المتواصلة بمضاعف متصاعد لتدريب النفس تدريجياً حتى
          3–4 ساعات متصلة، مع دمج الاستراحات القصيرة تلقائياً دون احتساب وقت الراحة.
        </p>
      </div>

      {/* Live Interactive Curve Preview Slider */}
      <div
        className="space-y-2 rounded-xl border p-4"
        style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label htmlFor="curve-preview-slider" className="font-bold">
            معاينة مباشرة: مدة خلوة متواصلة{' '}
            <span style={{ color: 'var(--jade)' }}>{formatDurationAr(previewMin * 60)}</span>
          </label>
          <div className="tabular flex items-center gap-3 font-bold">
            <span style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">+{formatNumber(preview.finalQi)} Qi</bdi>
            </span>
            <span style={{ color: 'var(--gold)' }}>
              <bdi dir="ltr">+{formatNumber(preview.rawStones)} حجر</bdi>
            </span>
          </div>
        </div>
        <input
          id="curve-preview-slider"
          type="range"
          min={15}
          max={240}
          step={15}
          value={previewMin}
          onChange={(e) => setPreviewMin(Number(e.target.value))}
          className="tap-target w-full accent-[var(--jade)]"
        />
        <div className="tabular flex justify-between text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          <span>15د</span>
          <span>60د</span>
          <span>2س</span>
          <span>3س</span>
          <span>4س</span>
        </div>
        <div
          className="tabular flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px]"
          style={{ borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          <span>
            متوسط المضاعف لهذه المدة:{' '}
            <strong style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">×{effectiveQiMult.toFixed(2)}</bdi> تشي
            </strong>{' '}
            ·{' '}
            <strong style={{ color: 'var(--gold)' }}>
              <bdi dir="ltr">×{effectiveStoneMult.toFixed(2)}</bdi> أحجار
            </strong>
          </span>
          <span>
            الأساس قبل الشرائح: <bdi dir="ltr">{BASE_QI_PER_MIN} Qi</bdi> و{' '}
            <bdi dir="ltr">{BASE_STONES_PER_MIN} حجر</bdi> / دقيقة
          </span>
        </div>
      </div>

      {/* Stitching & Safety Parameters */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="grace-min" className="block text-xs font-semibold">
            سماح الاستراحة القصيرة (<bdi dir="ltr">{SETTINGS_BOUNDS.micro_break_grace_minutes.min}–{SETTINGS_BOUNDS.micro_break_grace_minutes.max}</bdi> دقيقة)
          </label>
          <input
            id="grace-min"
            type="number"
            {...SETTINGS_BOUNDS.micro_break_grace_minutes}
            value={draft.toggl.micro_break_grace_minutes}
            onChange={(e) =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  micro_break_grace_minutes: Math.max(SETTINGS_BOUNDS.micro_break_grace_minutes.min,
                    Math.min(SETTINGS_BOUNDS.micro_break_grace_minutes.max, Math.round(Number(e.target.value)))),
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
          <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
            لو أوقفت التايمر للراحة ورجعت خلال هذه المدة، تندمج الجلستان كقعدة واحدة (ووقت الراحة نفسه
            لا يُحتسب).
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="context-rule" className="block text-xs font-semibold">
            قاعدة دمج الجلسات
          </label>
          <select
            id="context-rule"
            value={draft.toggl.context_rule}
            onChange={(e) =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  context_rule: e.target.value as SeclusionContextRule,
                },
              }))
            }
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            <option value="same_project">نفس المشروع فقط</option>
            <option value="any_eligible_project">أي مشروع مؤهّل</option>
          </select>
          <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
            تحدد هل يُسمح بدمج الجلسة بعد الاستراحة القصيرة لنفس المشروع فقط أم عند الانتقال لمشروع
            عمل آخر.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="quar-thresh" className="block text-xs font-semibold">
            حد الجلسة الطويلة / الحجر الصحي (<bdi dir="ltr">{SETTINGS_BOUNDS.quarantine_threshold_minutes.min}–{SETTINGS_BOUNDS.quarantine_threshold_minutes.max}</bdi> دقيقة)
          </label>
          <input
            id="quar-thresh"
            type="number"
            {...SETTINGS_BOUNDS.quarantine_threshold_minutes}
            value={draft.toggl.quarantine_threshold_minutes}
            onChange={e => {
              const minutes = Number(e.target.value);
              updateDraft(p => ({ ...p, toggl: { ...p.toggl, quarantine_threshold_minutes: minutes } }));
            }}
            onBlur={() => updateDraft(p => ({
              ...p, toggl: { ...p.toggl, quarantine_threshold_minutes: Math.max(
                SETTINGS_BOUNDS.quarantine_threshold_minutes.min,
                Math.min(SETTINGS_BOUNDS.quarantine_threshold_minutes.max, Math.round(p.toggl.quarantine_threshold_minutes))
              ) },
            }))}
            className="tap-target tabular w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
          <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
            حماية عند نسيان التايمر مفتوحاً (الافتراضي 360 د = 6 ساعات): أي جلسة أطول تتوقف للمراجعة
            في المحراب قبل احتسابها.
          </p>
        </div>
      </div>

      {/* Marginal Brackets Explanation */}
      <div
        className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--hairline)',
          color: 'var(--ink-muted)',
        }}
      >
        <strong style={{ color: 'var(--ink)' }}>كيف تعمل الشرائح التصاعدية؟</strong> كل دقيقة في
        الجلسة تُضرب في مضاعف الشريحة التي تقع فيها (مثل شرائح الكهرباء): أول 30 دقيقة مضاعفها منخفض
        للإحماء، وكلما واصلت حتى الساعة الرابعة يرتفع العائد للدقيقة، ثم يهدأ بعد 4 ساعات لتشجيعك على
        أخذ راحة حقيقية.
      </div>

      {/* Brackets Editor (Qi & Stones) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {([
          {
            key: 'qi_brackets' as const,
            title: 'شرائح مضاعف التشي (Qi)',
            subtitle: 'يرفع سرعة التقدم في المستويات كلما طالت الجلسة',
          },
          {
            key: 'stone_brackets' as const,
            title: 'شرائح مضاعف الأحجار الروحية',
            subtitle: 'يرفع عائد أحجار متجر البوابة بتدرّج متوازن',
          },
        ]).map(({ key, title, subtitle }) => (
          <div
            key={key}
            className="space-y-2.5 rounded-xl border p-3.5"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
          >
            <div>
              <div className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                {title}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                {subtitle}
              </div>
            </div>
            {draft.toggl[key].map((b, idx) => {
              const meta = describeBracketAr(b);
              return (
                <div key={`${key}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium" style={{ color: 'var(--ink)' }}>
                      {meta.label}
                    </div>
                    <div className="tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                      <bdi dir="ltr">{meta.range}</bdi>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span style={{ color: 'var(--ink-muted)' }}>×</span>
                    <input
                      type="number"
                      aria-label={`${title} ${meta.label}`}
                      step="0.05"
                      min={0.1}
                      max={5}
                      value={b.mult}
                      onChange={(e) => {
                        const nextMult = Math.max(0.1, Math.min(5, Number(e.target.value) || 1));
                        updateDraft((p) => {
                          const copy = p.toggl[key].map((item, i) =>
                            i === idx ? { ...item, mult: nextMult } : item
                          );
                          return { ...p, toggl: { ...p.toggl, [key]: copy } };
                        });
                      }}
                      className="tap-target tabular w-20 rounded-lg border px-2 text-xs"
                      style={{
                        background: 'var(--surface-lift)',
                        borderColor: 'var(--hairline-strong)',
                        color: 'var(--ink)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
