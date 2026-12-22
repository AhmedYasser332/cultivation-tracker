'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconSearch } from '@/client/components/icons';
import { SettingsAppearanceSection } from '@/client/components/settings/SettingsAppearanceSection';
import { SettingsConnectorsSection } from '@/client/components/settings/SettingsConnectorsSection';
import { SettingsGateEconomySection } from '@/client/components/settings/SettingsGateEconomySection';
import { SettingsRealmsBackupSection } from '@/client/components/settings/SettingsRealmsBackupSection';
import { SettingsSeclusionSection } from '@/client/components/settings/SettingsSeclusionSection';
import { SettingsWave1Section } from '@/client/components/settings/SettingsWave1Section';
import { useCultivation } from '@/client/store/cultivation-provider';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import { matchesArabicQuery } from '@/domain/i18n/ar';
import type { SettingsConfig } from '@/domain/types';

function countCustomizedLeaves(current: unknown, canonical: unknown): number {
  if (current === canonical) return 0;
  if (
    typeof current !== 'object' ||
    current === null ||
    typeof canonical !== 'object' ||
    canonical === null ||
    Array.isArray(current) ||
    Array.isArray(canonical)
  ) {
    return JSON.stringify(current) === JSON.stringify(canonical) ? 0 : 1;
  }
  const cObj = current as Record<string, unknown>;
  const dObj = canonical as Record<string, unknown>;
  const keys = new Set([...Object.keys(cObj), ...Object.keys(dObj)]);
  let count = 0;
  for (const k of keys) {
    count += countCustomizedLeaves(cObj[k], dObj[k]);
  }
  return count;
}

export function SettingsView() {
  const {
    data,
    isOffline,
    refreshBootstrap,
    pushToast,
    setSettingsDirty,
    applyThemePreview,
  } = useCultivation();

  const [draft, setDraft] = useState<SettingsConfig | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);

  // Derive active draft without calling setState in an effect
  const serverJson = useMemo(() => (data ? JSON.stringify(data.settings) : ''), [data]);
  const activeDraft = draft ?? data?.settings ?? null;

  const isDirty = useMemo(() => {
    if (!draft || !serverJson) return false;
    return JSON.stringify(draft) !== serverJson;
  }, [draft, serverJson]);

  useEffect(() => {
    setSettingsDirty(isDirty);
    return () => setSettingsDirty(false);
  }, [isDirty, setSettingsDirty]);

  const customizedCount = useMemo(() => {
    if (!activeDraft) return 0;
    return countCustomizedLeaves(activeDraft, DEFAULT_SETTINGS_CONFIG);
  }, [activeDraft]);

  const updateDraft = useCallback(
    (updater: (prev: SettingsConfig) => SettingsConfig) => {
      setDraft((prev) => {
        const base = prev ?? (data ? structuredClone(data.settings) : null);
        return base ? updater(base) : null;
      });
    },
    [data]
  );

  const saveSettings = useCallback(
    async (finalizeGate = false) => {
      if (!data || !activeDraft || saving || isOffline) return;
      setSaving(true);
      setVersionConflict(false);
      try {
        const res = await apiFetchJson<{
          queuedCount?: number;
          appliedImmediately?: string[];
        }>('/api/settings', {
          method: 'PUT',
          body: {
            expectedSettingsVersion: data.settingsVersion,
            finalizeGate: finalizeGate ? true : undefined,
            config: activeDraft,
          },
        });
        await refreshBootstrap(true);
        setDraft(null);

        if (finalizeGate) {
          pushToast('تم اعتماد وإغلاق التهيئة الأولى لبوابة الرواية بنجاح', 'success');
        } else if ((res.queuedCount ?? 0) > 0) {
          pushToast(
            `تم الحفظ — ${res.queuedCount} تعديلات اقتصادية دخلت فترة التهدئة (24 ساعة)`,
            'info'
          );
        } else {
          pushToast('تم حفظ الإعدادات وتطبيقها فوراً', 'success');
        }
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 409) {
          setVersionConflict(true);
          pushToast('تم تعديل الإعدادات في نافذة أخرى — يرجى التحديث أولاً', 'warning');
        } else {
          pushToast(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات', 'danger');
        }
      } finally {
        setSaving(false);
      }
    },
    [data, activeDraft, saving, isOffline, refreshBootstrap, pushToast]
  );

  if (!data || !activeDraft) return null;

  const showAppearance = matchesArabicQuery(
    'المظهر الثيمات الصوت الطبيعي الهجري التوقيت شريط التنقل الاطلس حجم الخط خروج PWA اختصارات',
    searchQuery
  );
  const showConnectors = matchesArabicQuery(
    'المصادر الربط Toggl Timestripe محاسبة قلب الداو المشاريع الاوزان الاعمال',
    searchQuery
  );
  const showSeclusion = matchesArabicQuery(
    'منحنى التركيز الخلوة الاستراحة الحجر الصحي الشرائح المضاعف',
    searchQuery
  );
  const showGate = matchesArabicQuery(
    'بوابة الرواية الاقتصاد الباقات الاسعار الفصول التهدئة الاختراق وتيرة المراتب الحد اليومي اليدوي',
    searchQuery
  );
  const showWave1 = matchesArabicQuery(
    'الطائفة المهام المحنة العقوبة الكسل الراحة الخزانة الحبوب الكنوز البخور الدرع الاكسير سقف الوزن العالم الداخلي التأسيس الناشئ الخالد صقل',
    searchQuery
  );
  const showBackup = matchesArabicQuery(
    'المراتب ال39 النسخ الاحتياطي التصدير الاستيراد الاستعادة JSON',
    searchQuery
  );

  return (
    <div className="space-y-5">
      {/* Header + Arabic Normalized Search + Customized Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
            مركز الإعدادات والتخصيص
          </h2>
          {customizedCount > 0 ? (
            <span
              className="tabular rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              مُخصّص (<bdi dir="ltr">{customizedCount}</bdi>)
            </span>
          ) : null}
        </div>

        <div className="relative w-full sm:w-72">
          <IconSearch
            size={16}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في الإعدادات (مثلاً: باقات، صوت، محاسبة)..."
            aria-label="بحث في الإعدادات"
            className="tap-target w-full rounded-xl border pe-3 ps-9 text-xs"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>
      </div>

      {/* 409 Optimistic Concurrency Reload Prompt */}
      {versionConflict ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-xs"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--ink)',
          }}
        >
          <div className="flex items-center gap-2">
            <IconAlert size={16} style={{ color: 'var(--crimson-text)' }} />
            <span>
              تعارض إصدارات الإعدادات (409): تم حفظ نسخة أحدث في نافذة أخرى. أعد تحميل أحدث الإعدادات قبل الحفظ.
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              const snap = await refreshBootstrap(true);
              if (snap) {
                setDraft(structuredClone(snap.settings));
                setVersionConflict(false);
              }
            }}
            className="tap-target rounded-xl px-3.5 py-1.5 text-xs font-semibold"
            style={{ background: 'var(--crimson)', color: '#FFFFFF' }}
          >
            تحميل النسخة الأحدث
          </button>
        </div>
      ) : null}

      {/* Sections */}
      {showAppearance ? (
        <SettingsAppearanceSection draft={activeDraft} updateDraft={updateDraft} />
      ) : null}
      {showGate ? (
        <SettingsGateEconomySection
          draft={activeDraft}
          updateDraft={updateDraft}
          onFinalizeGate={() => saveSettings(true)}
          saving={saving}
        />
      ) : null}
      {showWave1 ? (
        <SettingsWave1Section draft={activeDraft} updateDraft={updateDraft} />
      ) : null}
      {showConnectors ? (
        <SettingsConnectorsSection draft={activeDraft} updateDraft={updateDraft} />
      ) : null}
      {showSeclusion ? (
        <SettingsSeclusionSection
          draft={activeDraft}
          updateDraft={updateDraft}
          daoHeartBonusPct={
            data.effectiveDaoHeart?.effectiveBonusPct ?? data.accountState.dao_heart_bonus_pct
          }
        />
      ) : null}
      {showBackup ? <SettingsRealmsBackupSection /> : null}

      {!showAppearance && !showConnectors && !showSeclusion && !showGate && !showWave1 && !showBackup ? (
        <div
          className="rounded-2xl border p-8 text-center text-sm"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--hairline)',
            color: 'var(--ink-muted)',
          }}
        >
          لا توجد إعدادات مطابقة لعبارة البحث.
        </div>
      ) : null}

      {/* Sticky Dirty Save Bar cleanly separated above bottom dock */}
      {isDirty ? (
        <div
          className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--jade-border)',
            boxShadow: 'var(--shadow)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
            لديك تعديلات غير محفوظة في الإعدادات
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(structuredClone(data.settings));
                applyThemePreview(data.settings.account.theme);
              }}
              className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-semibold"
            >
              تراجع
            </button>
            <button
              type="button"
              disabled={saving || isOffline}
              onClick={() => saveSettings(false)}
              className="tap-target rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-50"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
