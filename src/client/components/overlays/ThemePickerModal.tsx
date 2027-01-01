'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconCheck } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import { THEME_CATALOG, type ThemeGroup } from '@/domain/themes';
import type { ThemeId } from '@/domain/types';

const GROUPS: Array<{ id: ThemeGroup; label: string }> = [
  { id: 'dual', label: 'ثنائي التباين — سماء ليلية وورق فاتح (5)' },
  { id: 'dark', label: 'ليلي كامل (4)' },
  { id: 'light', label: 'ورقي نهاري كامل (3)' },
];

export function ThemePickerModal() {
  const { data, applyThemePreview, refreshBootstrap, pushToast, isOffline } = useCultivationData();
  const { overlay, setOverlay, settingsDirty } = useCultivationUi();
  const [savingTheme, setSavingTheme] = useState<ThemeId | null>(null);

  if (overlay !== 'themes' || !data) return null;

  const activeTheme = data.settings.account.theme;

  async function selectTheme(themeId: ThemeId) {
    if (!data || savingTheme) return;
    if (isOffline) {
      applyThemePreview(themeId);
      pushToast('تم تطبيق المظهر كمعاينة مؤقتة محلياً (احفظه مجدداً بعد عودة الاتصال)', 'info');
      return;
    }
    if (settingsDirty) {
      pushToast('لديك تعديلات غير محفوظة في الإعدادات — احفظها أو تراجع عنها أولاً قبل تغيير الثيم', 'warning');
      return;
    }
    applyThemePreview(themeId);
    setSavingTheme(themeId);
    try {
      await apiFetchJson('/api/settings', {
        method: 'PUT',
        body: {
          expectedSettingsVersion: data.settingsVersion,
          config: {
            ...data.settings,
            account: {
              ...data.settings.account,
              theme: themeId,
            },
          },
        },
      });
      await refreshBootstrap(true);
      pushToast('تم حفظ الثيم الجديد', 'success');
    } catch (err) {
      applyThemePreview(activeTheme);
      pushToast(err instanceof Error ? err.message : 'تعذر حفظ الثيم — تم استعادة المظهر السابق', 'danger');
    } finally {
      setSavingTheme(null);
    }
  }

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="ثيمات محراب الصقل (12)"
      subtitle="جميع الثيمات مضبوطة بتباين WCAG 2.1 AA للقراءة المريحة ليلاً ونهاراً"
      maxWidth={640}
    >
      <div className="space-y-5">
        {GROUPS.map((group) => (
          <div key={group.id} className="space-y-2.5">
            <h3 className="m-0 text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
              {group.label}
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {THEME_CATALOG.filter((t) => t.group === group.id).map((t) => {
                const isSelected = activeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={savingTheme !== null}
                    data-selected={isSelected ? 'true' : undefined}
                    onClick={() => selectTheme(t.id)}
                    className="ct-theme-card tap-target flex items-center justify-between gap-3 rounded-xl border p-3 text-start"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold" style={{ color: 'var(--ink)' }}>
                        {t.name_ar}
                      </div>
                      <div className="truncate text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        <bdi dir="ltr">{t.name_en}</bdi>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {t.swatches.map((hex, idx) => (
                        <span
                          key={`${t.id}-${idx}`}
                          className="h-5 w-5 rounded-full border"
                          style={{
                            backgroundColor: hex,
                            borderColor: 'var(--hairline-strong)',
                          }}
                        />
                      ))}
                      {isSelected ? (
                        <IconCheck size={16} style={{ color: 'var(--jade)' }} />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </AppDialog>
  );
}
