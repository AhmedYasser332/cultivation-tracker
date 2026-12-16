'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconRefresh } from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { MohasbaActionMode, SettingsConfig, TimestripeHorizon } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
}

const HORIZONS: Array<{ id: TimestripeHorizon; label: string }> = [
  { id: 'day', label: 'يوم (Day)' },
  { id: 'week', label: 'أسبوع (Week)' },
  { id: 'month', label: 'شهر (Month)' },
  { id: 'quarter', label: 'ربع سنة (Quarter)' },
  { id: 'year', label: 'سنة (Year)' },
  { id: 'none', label: 'بدون أفق' },
];

const MOHASBA_MODES: Array<{ id: MohasbaActionMode; label: string }> = [
  { id: 'OFF', label: 'معطّل' },
  { id: 'DAO_HEART_ONLY', label: 'قلب الداو فقط' },
  { id: 'QI_ONLY', label: 'تشي فقط' },
  { id: 'QI_AND_STONES', label: 'تشي + أحجار' },
];

export function SettingsConnectorsSection({ draft, updateDraft }: Props) {
  const { data, refreshBootstrap, pushToast, isOffline } = useCultivation();

  const [togglToken, setTogglToken] = useState('');
  const [togglBaseline, setTogglBaseline] = useState<'now' | 'start_of_today'>('now');
  const [tsApiKey, setTsApiKey] = useState('');
  const [tsSpacesRaw, setTsSpacesRaw] = useState<string | null>(null);
  const [mhsUser, setMhsUser] = useState('');
  const [mhsPass, setMhsPass] = useState('');
  const [mhsBaseline, setMhsBaseline] = useState<'today' | 'tomorrow'>('today');
  const [busy, setBusy] = useState<string | null>(null);

  if (!data) return null;

  const connMap = new Map(data.connectorsSummary.map((c) => [c.source, c]));

  async function testToggl() {
    if (!togglToken.trim() || busy || isOffline) return;
    setBusy('toggl');
    try {
      await apiFetchJson('/api/settings/connectors/toggl/test', {
        method: 'POST',
        body: { apiToken: togglToken.trim(), baselineMode: togglBaseline },
      });
      setTogglToken('');
      pushToast('تم اختبار وحفظ مفتاح Toggl Track بنجاح', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'فشل الاتصال بـ Toggl', 'danger');
    } finally {
      setBusy(null);
    }
  }

  async function refreshTogglProjects() {
    if (busy || isOffline) return;
    setBusy('toggl_projects');
    try {
      await apiFetchJson('/api/settings/connectors/toggl/projects/refresh', { method: 'POST' });
      pushToast('تم تحديث قائمة مشاريع Toggl بنجاح', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث مشاريع Toggl', 'danger');
    } finally {
      setBusy(null);
    }
  }

  async function testTimestripe() {
    if (!tsApiKey.trim() || busy || isOffline) return;
    setBusy('timestripe');
    try {
      await apiFetchJson('/api/settings/connectors/timestripe/test', {
        method: 'POST',
        body: { apiKey: tsApiKey.trim() },
      });
      setTsApiKey('');
      pushToast('تم اختبار وحفظ مفتاح Timestripe بنجاح', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'فشل الاتصال بـ Timestripe', 'danger');
    } finally {
      setBusy(null);
    }
  }

  async function testMohasba() {
    if (!mhsUser.trim() || !mhsPass || busy || isOffline) return;
    setBusy('mohasba');
    try {
      await apiFetchJson('/api/settings/connectors/mohasba/test', {
        method: 'POST',
        body: {
          baseUrl: draft.mohasba.base_url,
          username: mhsUser.trim(),
          password: mhsPass,
          baselineMode: mhsBaseline,
        },
      });
      setMhsPass('');
      pushToast('تم ربط موقع محاسبة وتحميل قائمة الأعمال بنجاح', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'فشل الاتصال بموقع محاسبة', 'danger');
    } finally {
      setBusy(null);
    }
  }

  // Merge catalog actions with configured action_rules
  const catalogActions = data.mohasbaCatalog?.actions_json ?? [];
  const ruleKeys = Array.from(
    new Set([
      ...catalogActions.map((a) => a.id),
      ...Object.keys(draft.mohasba.action_rules),
    ])
  );
  const catalogLabelMap = new Map(
    catalogActions.map((a) => [a.id, a.label_ar || a.name || a.id])
  );

  return (
    <div className="space-y-5">
      {/* 1. Toggl Track */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              Toggl Track (جلسات الخلوة)
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              الحالة:{' '}
              <strong>
                {connMap.get('toggl')?.masked_hint
                  ? `متصل (${connMap.get('toggl')?.masked_hint})`
                  : 'غير مربوط'}
              </strong>
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold">
            <span>تفعيل</span>
            <input
              type="checkbox"
              checked={draft.toggl.enabled}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, toggl: { ...p.toggl, enabled: e.target.checked } }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto]">
          <input
            type="password"
            dir="ltr"
            value={togglToken}
            onChange={(e) => setTogglToken(e.target.value)}
            placeholder="Toggl API Token (من Profile Settings)"
            className="tap-target rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
          <select
            value={togglBaseline}
            onChange={(e) => setTogglBaseline(e.target.value as 'now' | 'start_of_today')}
            aria-label="نقطة البداية لـ Toggl"
            className="tap-target rounded-xl border px-3 text-xs"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            <option value="now">بدء الحساب من الآن</option>
            <option value="start_of_today">بدء الحساب من أول اليوم</option>
          </select>
          <button
            type="button"
            disabled={!togglToken.trim() || busy !== null || isOffline}
            onClick={testToggl}
            className="tap-target rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {busy === 'toggl' ? 'جارٍ الاختبار...' : 'اختبار وحفظ المفتاح'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="toggl-poll" className="mb-1 block text-xs font-semibold">
              فترة المزامنة التلقائية (دقيقة: 10–120)
            </label>
            <input
              id="toggl-poll"
              type="number"
              min={10}
              max={120}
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
                      10,
                      Math.min(120, Math.round(p.toggl.poll_interval_minutes) || 20)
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
              سقف وزن المشروع للأحجار (1.0–2.0)
            </label>
            <input
              id="toggl-cap"
              type="number"
              step="0.1"
              min={1}
              max={2}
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
                      1,
                      Math.min(2, p.toggl.stone_project_weight_cap || 1.25)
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
              className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <IconRefresh size={14} className={busy === 'toggl_projects' ? 'animate-spin' : ''} />
              <span>تحديث المشاريع</span>
            </button>
          </div>

          {data.togglProjects.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              اضغط &quot;تحديث المشاريع&quot; بعد ربط Toggl لتخصيص وزن كل مشروع.
            </div>
          ) : (
            <table className="ct-responsive-table w-full border-collapse text-xs">
              <thead>
                <tr className="text-start" style={{ borderBottom: '1px solid var(--hairline)' }}>
                  <th className="py-2 text-start">المشروع</th>
                  <th className="py-2 text-start">الوزن (0.0 – 3.0)</th>
                </tr>
              </thead>
              <tbody>
                {data.togglProjects.map((proj) => {
                  const key = String(proj.toggl_project_id);
                  const val = draft.toggl.project_weights[key] ?? 1;
                  return (
                    <tr key={key} style={{ borderBottom: '1px solid var(--hairline)' }}>
                      <td className="py-2 font-semibold">{proj.name}</td>
                      <td className="py-2">
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={3}
                          value={val}
                          onChange={(e) => {
                            const nextW = Math.max(0, Math.min(3, Number(e.target.value) || 0));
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
      </section>

      {/* 2. Timestripe */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              Timestripe (أهداف الآفاق)
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              الحالة:{' '}
              <strong>
                {connMap.get('timestripe')?.masked_hint
                  ? `متصل (${connMap.get('timestripe')?.masked_hint})`
                  : 'غير مربوط'}
              </strong>
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold">
            <span>تفعيل</span>
            <input
              type="checkbox"
              checked={draft.timestripe.enabled}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  timestripe: { ...p.timestripe, enabled: e.target.checked },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
          <input
            type="password"
            dir="ltr"
            value={tsApiKey}
            onChange={(e) => setTsApiKey(e.target.value)}
            placeholder="Timestripe API Key"
            className="tap-target rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
          <button
            type="button"
            disabled={!tsApiKey.trim() || busy !== null || isOffline}
            onClick={testTimestripe}
            className="tap-target rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {busy === 'timestripe' ? 'جارٍ الاختبار...' : 'اختبار وحفظ المفتاح'}
          </button>
        </div>

        <div>
          <label htmlFor="ts-spaces" className="mb-1 block text-xs font-semibold">
            معرّفات المساحات المسموح بها (مفصولة بفاصلة، اتركه فارغاً لكل المساحات)
          </label>
          <input
            id="ts-spaces"
            dir="ltr"
            value={tsSpacesRaw ?? draft.timestripe.space_ids.join(', ')}
            onChange={(e) => {
              const raw = e.target.value;
              setTsSpacesRaw(raw);
              updateDraft((p) => ({
                ...p,
                timestripe: {
                  ...p.timestripe,
                  space_ids: raw
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                },
              }));
            }}
            onBlur={() => setTsSpacesRaw(null)}
            placeholder="space-1, space-2"
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {HORIZONS.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border p-3 text-xs"
              style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
            >
              <div className="mb-2 font-bold">{h.label}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span style={{ color: 'var(--ink-muted)' }}>Qi</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={draft.timestripe.horizon_bonuses[h.id]?.qi ?? 0}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        timestripe: {
                          ...p.timestripe,
                          horizon_bonuses: {
                            ...p.timestripe.horizon_bonuses,
                            [h.id]: {
                              ...p.timestripe.horizon_bonuses[h.id],
                              qi: Math.max(0, Number(e.target.value) || 0),
                            },
                          },
                        },
                      }))
                    }
                    className="tap-target tabular mt-0.5 w-full rounded-lg border px-2 text-xs"
                    style={{
                      background: 'var(--surface-lift)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink)',
                    }}
                  />
                </label>
                <label className="block">
                  <span style={{ color: 'var(--ink-muted)' }}>أحجار</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={draft.timestripe.horizon_bonuses[h.id]?.stones ?? 0}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        timestripe: {
                          ...p.timestripe,
                          horizon_bonuses: {
                            ...p.timestripe.horizon_bonuses,
                            [h.id]: {
                              ...p.timestripe.horizon_bonuses[h.id],
                              stones: Math.max(0, Number(e.target.value) || 0),
                            },
                          },
                        },
                      }))
                    }
                    className="tap-target tabular mt-0.5 w-full rounded-lg border px-2 text-xs"
                    style={{
                      background: 'var(--surface-lift)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink)',
                    }}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Mohasba */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
              موقع محاسبة (قلب الداو والأعمال)
            </h3>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              الحالة:{' '}
              <strong>
                {connMap.get('mohasba')?.status === 'needs_reconnect'
                  ? 'انتهت الجلسة — يحتاج إعادة ربط'
                  : connMap.get('mohasba')?.masked_hint
                    ? `متصل (${connMap.get('mohasba')?.masked_hint})`
                    : 'غير مربوط'}
              </strong>
            </p>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold">
            <span>تفعيل</span>
            <input
              type="checkbox"
              checked={draft.mohasba.enabled}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  mohasba: { ...p.mohasba, enabled: e.target.checked },
                }))
              }
              className="h-5 w-5 accent-[var(--jade)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="mhs-url" className="mb-1 block text-xs font-semibold">
              رابط موقع محاسبة
            </label>
            <input
              id="mhs-url"
              dir="ltr"
              value={draft.mohasba.base_url}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  mohasba: { ...p.mohasba, base_url: e.target.value },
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
            <label htmlFor="mhs-bonus" className="mb-1 block text-xs font-semibold">
              أقصى مكافأة لقلب الداو (% إيجابي فقط 0–20)
            </label>
            <input
              id="mhs-bonus"
              type="number"
              min={0}
              max={20}
              value={draft.mohasba.max_dao_heart_bonus_pct}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  mohasba: {
                    ...p.mohasba,
                    max_dao_heart_bonus_pct: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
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

        {/* Native Login Connect Box */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            value={mhsUser}
            onChange={(e) => setMhsUser(e.target.value)}
            placeholder="اسم المستخدم في محاسبة"
            className="tap-target rounded-xl border px-3 text-xs"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
          <input
            type="password"
            value={mhsPass}
            onChange={(e) => setMhsPass(e.target.value)}
            placeholder="كلمة المرور"
            className="tap-target rounded-xl border px-3 text-xs"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
          <select
            value={mhsBaseline}
            onChange={(e) => setMhsBaseline(e.target.value as 'today' | 'tomorrow')}
            aria-label="تاريخ بدء محاسبة"
            className="tap-target rounded-xl border px-2 text-xs"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            <option value="today">بدء من اليوم</option>
            <option value="tomorrow">بدء من الغد</option>
          </select>
          <button
            type="button"
            disabled={!mhsUser.trim() || !mhsPass || busy !== null || isOffline}
            onClick={testMohasba}
            className="tap-target rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {busy === 'mohasba' ? 'جارٍ الربط...' : 'ربط وجلب الأعمال'}
          </button>
        </div>

        {/* Per-Action 4-Mode Rules Table */}
        <div className="space-y-2 pt-2">
          <div className="text-xs font-bold">
            تخصيص أعمال محاسبة (اختر ما يُكافأ بقلب الداو فقط أو التشي أو الأحجار)
          </div>
          {ruleKeys.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              اربط موقع محاسبة أولاً لتظهر كل أعمالك هنا وتحدد قاعدة كل عمل بمرونة كاملة.
            </div>
          ) : (
            <table className="ct-responsive-table w-full border-collapse text-xs">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--hairline)' }}>
                  <th className="py-2 text-start">العمل</th>
                  <th className="py-2 text-start">الوضع</th>
                  <th className="py-2 text-start">تشي</th>
                  <th className="py-2 text-start">أحجار</th>
                  <th className="py-2 text-start">قلب الداو</th>
                </tr>
              </thead>
              <tbody>
                {ruleKeys.map((actionId) => {
                  const rule = draft.mohasba.action_rules[actionId] ?? {
                    mode: 'DAO_HEART_ONLY' as MohasbaActionMode,
                    base_qi: 0,
                    base_stones: 0,
                    dao_heart_enabled: true,
                  };
                  const updateRule = (patch: Partial<typeof rule>) => {
                    updateDraft((p) => ({
                      ...p,
                      mohasba: {
                        ...p.mohasba,
                        action_rules: {
                          ...p.mohasba.action_rules,
                          [actionId]: { ...rule, ...patch },
                        },
                      },
                    }));
                  };

                  return (
                    <tr key={actionId} style={{ borderBottom: '1px solid var(--hairline)' }}>
                      <td className="py-2 font-semibold">
                        {catalogLabelMap.get(actionId) ?? actionId}
                      </td>
                      <td className="py-2">
                        <select
                          value={rule.mode}
                          onChange={(e) =>
                            updateRule({ mode: e.target.value as MohasbaActionMode })
                          }
                          className="tap-target rounded-lg border px-2 text-xs"
                          style={{
                            background: 'var(--surface)',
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
                      </td>
                      <td className="py-2">
                        <input
                          type="number"
                          min={0}
                          max={200}
                          disabled={rule.mode === 'OFF' || rule.mode === 'DAO_HEART_ONLY'}
                          value={rule.base_qi}
                          onChange={(e) => updateRule({ base_qi: Math.max(0, Number(e.target.value) || 0) })}
                          className="tap-target tabular w-16 rounded-lg border px-2 text-xs disabled:opacity-40"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--hairline-strong)',
                            color: 'var(--ink)',
                          }}
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          disabled={rule.mode !== 'QI_AND_STONES'}
                          value={rule.base_stones}
                          onChange={(e) =>
                            updateRule({ base_stones: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="tap-target tabular w-16 rounded-lg border px-2 text-xs disabled:opacity-40"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--hairline-strong)',
                            color: 'var(--ink)',
                          }}
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={rule.dao_heart_enabled}
                          onChange={(e) => updateRule({ dao_heart_enabled: e.target.checked })}
                          className="h-5 w-5 accent-[var(--jade)]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
