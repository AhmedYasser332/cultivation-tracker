'use client';

import { useMemo, useState } from 'react';
import { formatDurationAr, formatNumber } from '@/domain/i18n/ar';
import { scoreManualFocusSession } from '@/domain/seclusion';
import type { SeclusionContextRule, SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
  daoHeartBonusPct: number;
}

export function SettingsSeclusionSection({ draft, updateDraft, daoHeartBonusPct }: Props) {
  const [previewMin, setPreviewMin] = useState(90);

  const preview = useMemo(() => {
    return scoreManualFocusSession(previewMin, 1.0, draft, daoHeartBonusPct);
  }, [previewMin, draft, daoHeartBonusPct]);

  return (
    <section
      className="space-y-5 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          منحنى التركيز المتصاعد وقواعد الخلوة
        </h3>
        <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
          تُكافأ الجلسات المتواصلة بمضاعف متصاعد لتدريب النفس تدريجياً حتى 3–4 ساعات، مع دمج الاستراحات
          القصيرة تلقائياً.
        </p>
      </div>

      {/* Live Interactive Curve Preview Slider */}
      <div
        className="rounded-xl border p-4"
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
          className="tap-target mt-2 w-full accent-[var(--jade)]"
        />
        <div className="tabular flex justify-between text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          <span>15د</span>
          <span>60د</span>
          <span>2س</span>
          <span>3س</span>
          <span>4س</span>
        </div>
      </div>

      {/* Stitching Parameters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="grace-min" className="mb-1 block text-xs font-semibold">
            سماح الاستراحة القصيرة (0–30 دقيقة)
          </label>
          <input
            id="grace-min"
            type="number"
            min={0}
            max={30}
            value={draft.toggl.micro_break_grace_minutes}
            onChange={(e) =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  micro_break_grace_minutes: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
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
          <label htmlFor="context-rule" className="mb-1 block text-xs font-semibold">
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
        </div>

        <div>
          <label htmlFor="quar-thresh" className="mb-1 block text-xs font-semibold">
            حد الحجر الصحي (60–720 دقيقة)
          </label>
          <input
            id="quar-thresh"
            type="number"
            min={60}
            max={720}
            value={draft.toggl.quarantine_threshold_minutes}
            onChange={(e) =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  quarantine_threshold_minutes: Math.max(
                    60,
                    Math.min(720, Number(e.target.value) || 240)
                  ),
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

      {/* Brackets Editor (Qi & Stones) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {([
          { key: 'qi_brackets' as const, title: 'شرائح مضاعف التشي (Qi)' },
          { key: 'stone_brackets' as const, title: 'شرائح مضاعف الأحجار الروحية' },
        ]).map(({ key, title }) => (
          <div
            key={key}
            className="space-y-2 rounded-xl border p-3.5"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
          >
            <div className="text-xs font-bold">{title}</div>
            {draft.toggl[key].map((b, idx) => (
              <div key={`${key}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                <span className="tabular" style={{ color: 'var(--ink-muted)' }}>
                  <bdi dir="ltr">
                    {b.start_min}–{b.end_min ?? '∞'}m
                  </bdi>
                </span>
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--ink-muted)' }}>×</span>
                  <input
                    type="number"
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
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
