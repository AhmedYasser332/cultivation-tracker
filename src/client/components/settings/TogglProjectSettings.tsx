import { IconRefresh } from '@/client/components/icons';
import type { TogglProjectRow } from '@/client/types/bootstrap';
import type { SettingsConfig } from '@/domain/types';
import { SETTINGS_BOUNDS } from '@/domain/validation';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
  projects: TogglProjectRow[];
  busy: string | null;
  isOffline: boolean;
  refreshTogglProjects: () => Promise<void>;
}

export function TogglProjectSettings({ draft, updateDraft, projects, busy, isOffline, refreshTogglProjects }: Props) {
  const { stone_project_weight_cap: cap, project_weights: weight } = SETTINGS_BOUNDS;
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="toggl-poll" className="mb-1 block text-xs font-semibold">
            فترة المزامنة التلقائية (<bdi dir="ltr">{SETTINGS_BOUNDS.poll_interval_minutes.min}–{SETTINGS_BOUNDS.poll_interval_minutes.max}</bdi> دقيقة)
          </label>
          <input
            id="toggl-poll"
            type="number"
            {...SETTINGS_BOUNDS.poll_interval_minutes}
            value={draft.toggl.poll_interval_minutes}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) {
                updateDraft((p) => ({
                  ...p,
                  toggl: { ...p.toggl, poll_interval_minutes: v },
                }));
              }
            }}
            onBlur={() =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  poll_interval_minutes: Math.max(
                    SETTINGS_BOUNDS.poll_interval_minutes.min,
                    Math.min(SETTINGS_BOUNDS.poll_interval_minutes.max, Math.round(p.toggl.poll_interval_minutes))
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
        <div>
          <label htmlFor="toggl-cap" className="mb-1 block text-xs font-semibold">
            سقف وزن المشروع للأحجار (<bdi dir="ltr">{cap.min}–{cap.max}</bdi>)
          </label>
          <input
            id="toggl-cap"
            type="number"
            step="0.1"
            {...cap}
            value={draft.toggl.stone_project_weight_cap}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) {
                updateDraft((p) => ({
                  ...p,
                  toggl: { ...p.toggl, stone_project_weight_cap: v },
                }));
              }
            }}
            onBlur={() =>
              updateDraft((p) => ({
                ...p,
                toggl: {
                  ...p.toggl,
                  stone_project_weight_cap: Math.max(
                    cap.min, Math.min(cap.max, p.toggl.stone_project_weight_cap)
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

      {/* Toggl Projects Weights */}
      <div className="space-y-2 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold">أوزان مشاريع Toggl (0 = مستبعد)</span>
          <button
            type="button"
            disabled={busy !== null || isOffline}
            onClick={refreshTogglProjects}
            className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
          >
            <IconRefresh size={14} className={busy === 'toggl_projects' ? 'animate-spin' : ''} />
            <span>تحديث المشاريع</span>
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            اضغط &quot;تحديث المشاريع&quot; بعد ربط Toggl لتخصيص وزن كل مشروع.
          </div>
        ) : (
          <table className="ct-responsive-table w-full border-collapse text-xs">
            <thead>
              <tr className="text-start" style={{ borderBottom: '1px solid var(--hairline)' }}>
                <th className="py-2 text-start">المشروع</th>
                <th className="py-2 text-start">الوزن (<bdi dir="ltr">{weight.min}–{weight.max}</bdi>)</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((proj) => {
                const key = String(proj.toggl_project_id);
                const val = draft.toggl.project_weights[key] ?? 1;
                return (
                  <tr key={key} style={{ borderBottom: '1px solid var(--hairline)' }}>
                    <td className="py-2 font-semibold">{proj.name}</td>
                    <td className="py-2">
                      <input
                        type="number"
                        step="0.1"
                        {...weight}
                        value={val}
                        onChange={(e) => {
                          const nextW = Math.max(weight.min, Math.min(weight.max, Number(e.target.value) || 0));
                          updateDraft((p) => ({
                            ...p,
                            toggl: {
                              ...p.toggl,
                              project_weights: {
                                ...p.toggl.project_weights,
                                [key]: nextW,
                              },
                            },
                          }));
                        }}
                        className="tap-target tabular w-24 rounded-lg border px-2 text-xs"
                        style={{
                          background: 'var(--surface)',
                          borderColor: 'var(--hairline-strong)',
                          color: 'var(--ink)',
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
