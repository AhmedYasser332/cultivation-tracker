'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { matchesArabicQuery } from '@/domain/i18n/ar';
import { resetSection, reviewChanges } from './settings-review';
import { SettingsReviewDialog } from './SettingsReviewDialog';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert } from '@/client/components/icons';
import { SettingsAppearanceSection } from '@/client/components/settings/SettingsAppearanceSection';
import { SettingsConnectorsSection } from '@/client/components/settings/SettingsConnectorsSection';
import { SettingsDesktopRail } from '@/client/components/settings/SettingsDesktopRail';
import { SettingsGateEconomySection } from '@/client/components/settings/SettingsGateEconomySection';
import { SettingsInnerWorldSection } from '@/client/components/settings/SettingsInnerWorldSection';
import { SettingsMobileHome } from '@/client/components/settings/SettingsMobileHome';
import { SettingsRealmsBackupSection } from '@/client/components/settings/SettingsRealmsBackupSection';
import { SettingsSeclusionSection } from '@/client/components/settings/SettingsSeclusionSection';
import { SettingsWave1Section } from '@/client/components/settings/SettingsWave1Section';
import {
  countCoolingOffForSection,
  mapZodPathToSection,
  readStoredSettingsSection,
  searchSettingsSections,
  SETTINGS_SECTIONS,
  writeStoredSettingsSection,
  type SettingsSectionDef,
  type SettingsSectionKey,
} from '@/client/components/settings/settings-nav-config';
import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import { THEME_CATALOG } from '@/domain/themes';
import type { SettingsConfig } from '@/domain/types';
import { SettingsConfigSchema } from '@/domain/validation';
import { rebaseDraft, type SettingsDraft } from '@/client/store/settings-draft';
import { normalizeWard } from '@/domain/shop/effects';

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
  const { data, isOffline, refreshBootstrap, pushToast, applyThemePreview } = useCultivationData();
  const { setSettingsDirty, destination } = useCultivationNavigation();

  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const draftRevision = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSection, setActiveSection] = useState<SettingsSectionKey>(() =>
    readStoredSettingsSection()
  );
  // Mobile (< lg) always lands on SettingsMobileHome first (never bypassed by desktop localStorage)
  const [mobileDrilldownOpen, setMobileDrilldownOpen] = useState(false);
  const [review, setReview] = useState<boolean | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  const [lastRequest, remember] = useState<typeof destination | null>(null);
  if (destination.settingsSection && lastRequest !== destination) {
    remember(destination);
    setActiveSection(destination.settingsSection);
    setMobileDrilldownOpen(true);
    setSearchQuery('');
  }
  const [saving, setSaving] = useState(false);
  const [saveConflict, setVersionConflict] = useState(false);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<SettingsSectionKey, string[]>>>({});

  const activeDraft = draft?.value ?? data?.settings ?? null;
  const initialized = !!data?.accountState.gate_initialized;
  const changes = useMemo(() => draft ? reviewChanges(draft.base, draft.value, initialized) : [],
    [draft, initialized]);
  const isDirty = changes.length > 0;
  const versionConflict = saveConflict || Boolean(draft && !saving && draft.baseSettingsVersion !== data?.settingsVersion);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) setSettingsDirty(isDirty || saving); });
    return () => { cancelled = true; };
  }, [isDirty, saving, setSettingsDirty]);

  useEffect(() => () => setSettingsDirty(false), [setSettingsDirty]);

  const customizedCount = useMemo(() => {
    if (!activeDraft) return 0;
    return countCustomizedLeaves(activeDraft, DEFAULT_SETTINGS_CONFIG);
  }, [activeDraft]);

  const filteredSections = useMemo(() => searchSettingsSections(searchQuery), [searchQuery]);

  const effectiveActiveSection: SettingsSectionKey = useMemo(() => {
    if (filteredSections.some((s) => s.key === activeSection)) return activeSection;
    return filteredSections[0]?.key ?? activeSection;
  }, [filteredSections, activeSection]);

  const pendingKeys = useMemo(
    () => (data?.pendingCoolingOff ?? []).map((p) => p.setting_key),
    [data?.pendingCoolingOff]
  );

  const handleSelectSection = useCallback((key: SettingsSectionKey, openMobile = false) => {
    setActiveSection(key);
    writeStoredSettingsSection(key);
    if (openMobile) setMobileDrilldownOpen(true);
    requestAnimationFrame(() => {
      const root = content.current;
      if (!root || !root.offsetWidth) return;
      const match = searchQuery.trim() && Array.from(root.querySelectorAll<HTMLElement>('label, h2, h3, h4, summary, button'))
        .find(el => el.offsetWidth && matchesArabicQuery(el.textContent ?? '', searchQuery));
      const target = match || root;
      target.scrollIntoView({ block: match ? 'center' : 'start' });
      if (searchQuery.trim()) {
        target.style.outline = '2px solid var(--jade)';
        setTimeout(() => target.style.removeProperty('outline'), 1500);
      }
    });
  }, [searchQuery]);

  const updateDraft = useCallback(
    (updater: (prev: SettingsConfig) => SettingsConfig) => {
      if (!data) return;
      setSectionErrors({});
      const revision = ++draftRevision.current;
      setDraft(prev => {
        const base = prev?.base ?? data.settings;
        const value = updater(prev?.value ?? base);
        if (!saving && JSON.stringify(value) === JSON.stringify(base)) return null;
        return { value, base, baseSettingsVersion: prev?.baseSettingsVersion ?? data.settingsVersion, draftRevision: revision };
      });
    },
    [data, saving]
  );

  const saveSettings = useCallback(
    async (finalizeGate = false, reviewed = false) => {
      if (!data || !activeDraft || saving || isOffline || versionConflict) return;
      const submitted = draft ?? {
        base: data.settings, value: activeDraft, baseSettingsVersion: data.settingsVersion, draftRevision: draftRevision.current,
      };
      const draftToSave = submitted.value;

      // Cross-section Zod validation so errors in unmounted sections never silently fail
      const normalizedDraft = normalizeWard(draftToSave, 'in');
      const validation = SettingsConfigSchema.safeParse(normalizedDraft);
      if (!validation.success) {
        const grouped: Partial<Record<SettingsSectionKey, string[]>> = {};
        let firstInvalid: SettingsSectionKey | null = null;
        for (const issue of validation.error.issues) {
          const sec = mapZodPathToSection(issue.path as Array<string | number>);
          if (!firstInvalid) firstInvalid = sec;
          grouped[sec] = [...(grouped[sec] ?? []), issue.message];
        }
        setSectionErrors(grouped);
        if (firstInvalid) {
          if (!filteredSections.some((s) => s.key === firstInvalid)) {
            setSearchQuery('');
          }
          handleSelectSection(firstInvalid, true);
        }
        pushToast('توجد قيم غير صالحة في أحد أقسام الإعدادات — تم الانتقال إلى القسم المعني', 'warning');
        return;
      }

      if (!reviewed) return setReview(finalizeGate);
      setSaving(true);
      setVersionConflict(false);
      setSectionErrors({});
      try {
        const res = await apiFetchJson<{
          newSettingsVersion: number;
          queuedCoolingOff?: unknown[];
          appliedImmediately?: string[];
        }>('/api/settings', {
          method: 'PUT',
          body: {
            expectedVersion: submitted.baseSettingsVersion,
            finalizeGate: finalizeGate ? true : undefined,
            config: validation.data,
          },
        });
        const snap = await refreshBootstrap(true);
        if (!snap || snap.settingsVersion !== res.newSettingsVersion) {
          // A concurrent save or failed refresh must never become an implicit overwrite.
          setVersionConflict(true);
          pushToast('تم الحفظ وتعذّر مطابقة الإصدار الجديد. راجع أحدث نسخة قبل متابعة التعديل.', 'warning');
          return;
        }
        setDraft(current => current ? rebaseDraft(current, snap.settings, snap.settingsVersion, submitted) : null);

        if (finalizeGate) {
          pushToast('تم اعتماد وإغلاق التهيئة الأولى لبوابة الرواية بنجاح', 'success');
        } else if ((res.queuedCoolingOff?.length ?? 0) > 0) {
          pushToast(
            `تم الحفظ — ${res.queuedCoolingOff?.length} تعديلات اقتصادية دخلت فترة التهدئة (24 ساعة)`,
            'info'
          );
        } else {
          pushToast('تم حفظ الإعدادات وتطبيقها فوراً', 'success');
        }
      } catch (err) {
        if (err instanceof ApiRequestError && err.payload.ambiguous) {
          pushToast(err.message, 'warning');
          await refreshBootstrap(true);
        } else if (err instanceof ApiRequestError && err.status === 409) {
          setVersionConflict(true);
          await refreshBootstrap(true);
          pushToast('تم تعديل الإعدادات في نافذة أخرى — يرجى التحديث أولاً', 'warning');
        } else {
          pushToast(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات', 'danger');
        }
      } finally {
        setSaving(false);
      }
    },
    [data, draft, activeDraft, versionConflict, saving, isOffline, filteredSections, refreshBootstrap, pushToast, handleSelectSection]
  );

  if (!data || !activeDraft) return null;

  const activeSectionMeta =
    SETTINGS_SECTIONS.find((s) => s.key === effectiveActiveSection) ?? SETTINGS_SECTIONS[0]!;

  const renderSectionSummary = (sec: SettingsSectionDef): string => {
    switch (sec.key) {
      case 'appearance': {
        const t = THEME_CATALOG.find((item) => item.id === activeDraft.account.theme);
        return `الثيم: ${t?.name_ar ?? activeDraft.account.theme} · ${activeDraft.account.sound_enabled ? 'صوت طبيعي مفعّل' : 'صامت'}`;
      }
      case 'connectors': {
        const enabled = [
          activeDraft.toggl.enabled ? 'Toggl' : null,
          activeDraft.timestripe.enabled ? 'Timestripe' : null,
          activeDraft.mohasba.enabled ? 'محاسبة' : null,
        ].filter(Boolean);
        return enabled.length > 0 ? `مفعّل: ${enabled.join(' · ')}` : 'لا توجد مصادر مفعّلة حالياً';
      }
      case 'seclusion':
        return `سماح الراحة ${activeDraft.toggl.micro_break_grace_minutes}د · سقف وزن الأحجار ×${activeDraft.toggl.stone_project_weight_cap}`;
      case 'gate':
        return `الفصل ${activeDraft.novel_gate.single_chapter_cost} حجر · وتيرة ×${activeDraft.progression.realm_pacing_scale}`;
      case 'sect_tribulation':
        return `حد المحنة ${activeDraft.tribulation.daily_min_minutes}د/يوم · ${activeDraft.pavilion.enabled ? 'الخزانة مفعّلة' : 'الخزانة معطلة'}`;
      case 'inner_world':
        return activeDraft.inner_world.foundation_gates_enabled
          ? `بوابات السقف مفعّلة · صقل الناشئ ${activeDraft.inner_world.refine_cost_per_delta_fledgling} جوهر`
          : 'بوابات السقف معطلة';
      case 'realms_backup':
        return 'المراتب الـ 39 والنسخ الاحتياطي والاستعادة JSON';
    }
  };

  const renderSectionBadge = (sec: SettingsSectionDef) => {
    const count = changes.filter(change => change.section === sec.key).length;
    return <span className="flex flex-wrap items-center gap-1">
      {!!count && <span className="rounded-full bg-(--jade-wash) px-2 text-xs text-(--jade)" title="تعديلات غير محفوظة">● {count}</span>}
      {renderStatus(sec)}
    </span>;
  };

  const renderStatus = (sec: SettingsSectionDef) => {
    const errs = sectionErrors[sec.key]?.length ?? 0;
    if (errs > 0) {
      return (
        <span
          className="tabular rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ background: 'var(--crimson-wash)', color: 'var(--crimson-text)' }}
        >
          <bdi dir="ltr">{errs}</bdi> خطأ
        </span>
      );
    }
    const pendingCount = countCoolingOffForSection(sec, pendingKeys);
    if (pendingCount > 0) {
      return (
        <span
          className="tabular rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
          title="تعديلات قيد التهدئة (24 ساعة)"
        >
          <bdi dir="ltr">{pendingCount}</bdi> تهدئة
        </span>
      );
    }
    return null;
  };

  const renderActiveSectionContent = () => {
    switch (effectiveActiveSection) {
      case 'appearance':
        return <SettingsAppearanceSection draft={activeDraft} updateDraft={updateDraft} />;
      case 'connectors':
        return <SettingsConnectorsSection draft={activeDraft} updateDraft={updateDraft} />;
      case 'seclusion':
        return (
          <SettingsSeclusionSection
            draft={activeDraft}
            updateDraft={updateDraft}
            daoHeartBonusPct={
              data.effectiveDaoHeart?.effectiveBonusPct ?? data.accountState.dao_heart_bonus_pct
            }
          />
        );
      case 'gate':
        return (
          <SettingsGateEconomySection
            draft={activeDraft}
            updateDraft={updateDraft}
            onFinalizeGate={() => saveSettings(true)}
            saving={saving || versionConflict}
          />
        );
      case 'sect_tribulation':
        return <SettingsWave1Section draft={activeDraft} updateDraft={updateDraft} />;
      case 'inner_world':
        return <SettingsInnerWorldSection draft={activeDraft} updateDraft={updateDraft} />;
      case 'realms_backup':
        return <SettingsRealmsBackupSection settingsDirty={isDirty} saving={saving} />;
    }
  };

  const currentErrors = sectionErrors[effectiveActiveSection] ?? [];

  return (
    <div className="space-y-5">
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
              تحتاج الإعدادات إلى مراجعة أحدث نسخة. يمكنك دمج تعديلاتك المحلية ومراجعتها قبل الحفظ. عند التعارض تبقى قيمة المسودة للحقل المعدّل.
            </span>
          </div>
          <button type="button" disabled={saving} className="ct-surface-btn tap-target rounded-xl border px-4"
            onClick={async () => {
              const snap = await refreshBootstrap(true);
              if (!snap) return;
              setDraft(current => current ? rebaseDraft(current, snap.settings, snap.settingsVersion) : null);
              setVersionConflict(false);
            }}>
            دمج التعديلات للمراجعة
          </button>
          <button type="button" disabled={saving} className="ct-surface-btn tap-target rounded-xl border px-4"
            onClick={async () => {
              const revision = draftRevision.current;
              const snap = await refreshBootstrap(true);
              if (!snap || revision !== draftRevision.current) return;
              setDraft(null);
              setSectionErrors({});
              applyThemePreview(snap.settings.account.theme);
              setVersionConflict(false);
            }}>
            تجاهل المسودة وتحميل الأحدث
          </button>
        </div>
      ) : null}

      {/* Mobile Home Category List (< lg when not drilled into a section) */}
      {!mobileDrilldownOpen ? (
        <SettingsMobileHome
          sections={filteredSections}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenSection={(key) => handleSelectSection(key, true)}
          renderSummary={renderSectionSummary}
          renderSectionBadge={renderSectionBadge}
          customizedCount={customizedCount}
        />
      ) : null}

      {/* Desktop Master-Detail Grid + Mobile Subview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <SettingsDesktopRail
          sections={filteredSections}
          activeSection={effectiveActiveSection}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectSection={(key) => handleSelectSection(key, false)}
          renderSectionBadge={renderSectionBadge}
          customizedCount={customizedCount}
        />

        <div className={`${mobileDrilldownOpen ? 'block' : 'hidden lg:block'} min-w-0 space-y-4`}>
          {/* Mobile Subview Back Bar */}
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileDrilldownOpen(false)}
              className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
            >
              <svg
                width={15}
                height={15}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
              <span>رجوع إلى الأقسام</span>
            </button>
            <span className="truncate text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
              {activeSectionMeta.navLabelAr}
            </span>
          </div>

          {/* Section Validation Errors Banner */}
          {currentErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-xl border p-3.5 text-xs"
              style={{
                background: 'var(--crimson-wash)',
                borderColor: 'var(--crimson-border)',
                color: 'var(--ink)',
              }}
            >
              <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--crimson-text)' }}>
                <IconAlert size={14} />
                <span>يرجى مراجعة القيم غير الصالحة في هذا القسم:</span>
              </div>
              <ul className="m-0 mt-1 list-disc space-y-0.5 ps-4 text-[11px]">
                {currentErrors.map((msg, i) => (
                  <li key={`${msg}-${i}`}>{msg}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div ref={content} className="scroll-mt-24 space-y-3 rounded-xl" key={resetVersion}>
            {effectiveActiveSection !== 'realms_backup' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{activeSectionMeta.navLabelAr}</strong>
                <button type="button" className="ct-surface-btn tap-target rounded-xl border px-3 text-xs" disabled={saving}
                  onClick={() => {
                    updateDraft(value => resetSection(value, effectiveActiveSection));
                    setResetVersion(v => v + 1);
                    if (effectiveActiveSection === 'appearance') applyThemePreview(DEFAULT_SETTINGS_CONFIG.account.theme);
                  }}>استعادة الافتراضي</button>
              </div>
            )}
            {renderActiveSectionContent()}
          </div>
        </div>
      </div>

      {review !== null && <SettingsReviewDialog changes={changes} finalize={review}
        disabled={saving || isOffline || versionConflict} onClose={() => setReview(null)}
        onSave={() => { setReview(null); void saveSettings(review, true); }} />}

      {/* Sticky Dirty Save Bar cleanly separated above bottom dock */}
      {isDirty ? (
        <div
          className="sticky bottom-[calc(var(--dock-height,76px)+8px)] z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 lg:bottom-4"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--jade-border)',
            boxShadow: 'var(--shadow)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
            لديك تعديلات غير محفوظة في الإعدادات
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setVersionConflict(false);
                setDraft(null);
                setSectionErrors({});
                applyThemePreview(data.settings.account.theme);
              }}
              className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-semibold"
            >
              تراجع
            </button>
            <button
              type="button"
              disabled={saving || isOffline || versionConflict}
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
