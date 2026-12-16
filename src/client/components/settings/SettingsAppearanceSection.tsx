'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { playNaturalSound } from '@/client/audio/natural-audio';
import {
  IconDownload,
  IconKeyboard,
  IconLogOut,
  IconPalette,
  IconVolume,
} from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import {
  FONT_SCALE_OPTIONS,
  NATURAL_SOUNDS_CATALOG,
  THEME_CATALOG,
} from '@/domain/themes';
import type { NaturalSoundId, SettingsConfig } from '@/domain/types';

interface Props {
  draft: SettingsConfig;
  updateDraft: (updater: (prev: SettingsConfig) => SettingsConfig) => void;
}

export function SettingsAppearanceSection({ draft, updateDraft }: Props) {
  const {
    data,
    atlasState,
    setAtlasState,
    navPosition,
    setNavPosition,
    fontScale,
    setFontScale,
    applyThemePreview,
    setOverlay,
    canInstallPwa,
    promptInstallPwa,
    pushToast,
    isOffline,
  } = useCultivation();

  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout(allDevices: boolean) {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiFetchJson('/api/auth/logout', {
        method: 'POST',
        body: { allDevices },
        skipAuthRedirect: true,
      });
      window.location.assign('/login');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تسجيل الخروج', 'danger');
      setLoggingOut(false);
    }
  }

  return (
    <section
      className="space-y-5 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <div>
          <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            المظهر والصوت وتفضيلات الجهاز
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            الثيم والصوت والتوقيت تُحفظ على الخادم؛ موضع الشريط وحجم الخط محفوظة محلياً لكل جهاز.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOverlay('themes')}
          className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        >
          <IconPalette size={15} />
          <span>استعراض الثيمات (12)</span>
        </button>
      </div>

      {/* Theme Select + Timezone */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="set-theme" className="mb-1 block text-xs font-semibold">
            الثيم النشط
          </label>
          <select
            id="set-theme"
            value={draft.account.theme}
            onChange={(e) => {
              const nextTheme = e.target.value as SettingsConfig['account']['theme'];
              applyThemePreview(nextTheme);
              updateDraft((prev) => ({
                ...prev,
                account: { ...prev.account, theme: nextTheme },
              }));
            }}
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            {THEME_CATALOG.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_ar} ({t.name_en})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="set-tz" className="mb-1 block text-xs font-semibold">
            المنطقة الزمنية (<bdi dir="ltr">IANA Timezone</bdi>)
          </label>
          <input
            id="set-tz"
            dir="ltr"
            value={draft.account.iana_timezone}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                account: { ...prev.account, iana_timezone: e.target.value },
              }))
            }
            placeholder="Africa/Cairo"
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>
      </div>

      {/* Hijri + Natural Non-Musical Audio */}
      <div className="space-y-3 rounded-xl border p-4" style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}>
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-sm">
          <span>عرض التاريخ الهجري بجانب الميلادي في المحراب</span>
          <input
            type="checkbox"
            checked={draft.account.show_hijri_date}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                account: { ...prev.account, show_hijri_date: e.target.checked },
              }))
            }
            className="h-5 w-5 accent-[var(--jade)]"
          />
        </label>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-sm">
          <span>تفعيل المؤثرات الصوتية الطبيعية (أصوات طبيعة فقط دون أي موسيقى)</span>
          <input
            type="checkbox"
            checked={draft.account.sound_enabled}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                account: { ...prev.account, sound_enabled: e.target.checked },
              }))
            }
            className="h-5 w-5 accent-[var(--jade)]"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-[1fr_1fr_auto]">
          <div>
            <label htmlFor="set-sound-id" className="mb-1 block text-xs font-semibold">
              الصوت الطبيعي
            </label>
            <select
              id="set-sound-id"
              value={draft.account.sound_id}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  account: { ...prev.account, sound_id: e.target.value as NaturalSoundId },
                }))
              }
              className="tap-target w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              {NATURAL_SOUNDS_CATALOG.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name_ar}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-sound-vol" className="mb-1 block text-xs font-semibold">
              مستوى الصوت (<bdi dir="ltr" className="tabular">{Math.round(draft.account.sound_volume * 100)}%</bdi>)
            </label>
            <input
              id="set-sound-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={draft.account.sound_volume}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  account: { ...prev.account, sound_volume: Number(e.target.value) },
                }))
              }
              className="tap-target w-full accent-[var(--jade)]"
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() =>
                playNaturalSound(draft.account.sound_id, draft.account.sound_volume)
              }
              className="tap-target inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold sm:w-auto"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <IconVolume size={15} />
              <span>تجربة</span>
            </button>
          </div>
        </div>
      </div>

      {/* Per-Device Layout Preferences (LocalStorage) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <div className="mb-1.5 text-xs font-semibold">موضع شريط التنقل (لهذا الجهاز)</div>
          <div className="grid grid-cols-2 gap-1.5">
            {([
              { id: 'bottom', label: 'سفلي عائم' },
              { id: 'top', label: 'علوي ثابت' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setNavPosition(opt.id)}
                className="tap-target rounded-xl border px-2 text-xs font-semibold"
                style={{
                  background: navPosition === opt.id ? 'var(--jade-wash)' : 'var(--surface)',
                  borderColor: navPosition === opt.id ? 'var(--jade-border)' : 'var(--hairline)',
                  color: navPosition === opt.id ? 'var(--jade)' : 'var(--ink-soft)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold">حالة أطلس المراتب (سطح المكتب)</div>
          <div className="grid grid-cols-3 gap-1">
            {([
              { id: 'expanded', label: 'موسّع' },
              { id: 'collapsed', label: 'مصغّر' },
              { id: 'hidden', label: 'مخفي' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAtlasState(opt.id)}
                className="tap-target rounded-xl border px-1 text-xs font-semibold"
                style={{
                  background: atlasState === opt.id ? 'var(--jade-wash)' : 'var(--surface)',
                  borderColor: atlasState === opt.id ? 'var(--jade-border)' : 'var(--hairline)',
                  color: atlasState === opt.id ? 'var(--jade)' : 'var(--ink-soft)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold">حجم الخط (لهذا الجهاز)</div>
          <div className="grid grid-cols-4 gap-1">
            {FONT_SCALE_OPTIONS.map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setFontScale(sc)}
                className="tap-target tabular rounded-xl border px-1 text-xs font-semibold"
                style={{
                  background: fontScale === sc ? 'var(--jade-wash)' : 'var(--surface)',
                  borderColor: fontScale === sc ? 'var(--jade-border)' : 'var(--hairline)',
                  color: fontScale === sc ? 'var(--jade)' : 'var(--ink-soft)',
                }}
              >
                <bdi dir="ltr">{sc}%</bdi>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* PWA Install + Shortcuts + Logout */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3" style={{ borderTop: '1px solid var(--hairline)' }}>
        <div className="flex flex-wrap items-center gap-2">
          {canInstallPwa ? (
            <button
              type="button"
              onClick={promptInstallPwa}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              <IconDownload size={15} />
              <span>تثبيت التطبيق (PWA)</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setOverlay('shortcuts')}
            className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            <IconKeyboard size={15} />
            <span>اختصارات لوحة المفاتيح</span>
          </button>
        </div>

        {data?.authRequired ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loggingOut || isOffline}
              onClick={() => handleLogout(false)}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <IconLogOut size={15} />
              <span>تسجيل الخروج</span>
            </button>
            <button
              type="button"
              disabled={loggingOut || isOffline}
              onClick={() => handleLogout(true)}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
              style={{
                background: 'var(--crimson-wash)',
                borderColor: 'var(--crimson-border)',
                color: 'var(--crimson-text)',
              }}
            >
              <IconLogOut size={15} />
              <span>خروج من كل الأجهزة</span>
            </button>
          </div>
        ) : (
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            الدخول المفتوح مفعّل بدون كلمة مرور
          </span>
        )}
      </div>
    </section>
  );
}
