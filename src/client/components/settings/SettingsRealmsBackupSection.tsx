'use client';

import { useState, type ChangeEvent } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconDownload, IconUpload } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData } from '@/client/store/cultivation-provider';

export function SettingsRealmsBackupSection({ settingsDirty, saving }: { settingsDirty: boolean; saving: boolean }) {
  const { data, refreshBootstrap, pushToast, isOffline } = useCultivationData();
  const [busy, setBusy] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<null | 'realms' | 'restore' | 'settingsOnly'>(null);
  const [parsedPayload, setParsedPayload] = useState<unknown>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const needsConsent = settingsDirty && previewMode !== 'realms';
  const [previewSummary, setPreviewSummary] = useState('');

  if (!data) return null;

  function triggerDownload(filename: string, obj: unknown) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportFullBackup() {
    if (busy || isOffline) return;
    setBusy('export_backup');
    try {
      const backup = await apiFetchJson<Record<string, unknown>>('/api/backup/export');
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerDownload(`cultivation-backup-${dateStr}.json`, backup);
      pushToast('تم تصدير النسخة الاحتياطية الكاملة (بدون مفاتيح سرية)', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية', 'danger');
    } finally {
      setBusy(null);
    }
  }

  function handleExportRealms() {
    if (!data) return;
    triggerDownload('cultivation-realms-39.json', { realms: data.realms });
    pushToast('تم تصدير جدول المراتب الـ 39', 'info');
  }

  async function handleFileSelect(
    ev: ChangeEvent<HTMLInputElement>,
    mode: 'realms' | 'restore' | 'settingsOnly'
  ) {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      setParsedPayload(json);
      if (mode === 'realms') {
        const list = Array.isArray(json.realms) ? json.realms : Array.isArray(json) ? json : [];
        setPreviewSummary(`ملف مراتب يحتوي على ${list.length} مرتبة (يشترط 39 مرتبة متصاعدة).`);
      } else if (mode === 'restore') {
        const ledgerCount = Array.isArray(json.ledger_entries) ? json.ledger_entries.length : 0;
        const unlockedCount = Array.isArray(json.unlocked_chapters) ? json.unlocked_chapters.length : 0;
        setPreviewSummary(
          `نسخة احتياطية كاملة: ${ledgerCount} قيد سجل و ${unlockedCount} فصل مفتوح. تعمل فقط على قاعدة بيانات فارغة.`
        );
      } else {
        setPreviewSummary(
          'استيراد الإعدادات فقط مع الحفاظ على سجل التشي والأحجار وتطبيق قواعد التهدئة (24 ساعة).'
        );
      }
      setAcknowledged(false);
      setPreviewMode(mode);
    } catch {
      pushToast('ملف JSON غير صالح — تأكد من سلامة التنسيق', 'danger');
    }
  }

  async function confirmImport() {
    if (!data || !previewMode || !parsedPayload || busy || saving || isOffline || (needsConsent && !acknowledged)) return;
    setBusy(previewMode);
    try {
      if (previewMode === 'realms') {
        const raw = parsedPayload as Record<string, unknown>;
        const realms = Array.isArray(raw.realms) ? raw.realms : raw;
        await apiFetchJson('/api/settings/realms', {
          method: 'PUT',
          body: { realms },
        });
        pushToast('تم تحديث تعريفات المراتب الـ 39 بنجاح', 'success');
      } else if (previewMode === 'restore') {
        const exportedAt = String((parsedPayload as Record<string, unknown>)?.exported_at ?? '');
        await apiFetchJson('/api/backup/restore', {
          method: 'POST',
          idempotencyIntent: `backup_restore:${exportedAt}:${JSON.stringify(parsedPayload).length}`,
          body: parsedPayload,
        });
        pushToast('تمت استعادة النسخة الاحتياطية الكاملة بنجاح', 'success');
      } else {
        const raw = parsedPayload as Record<string, unknown>;
        const versions = Array.isArray(raw.settings_versions)
          ? (raw.settings_versions as Array<{ config_json?: unknown }>)
          : [];
        const config =
          raw.config ??
          versions[versions.length - 1]?.config_json ??
          raw;
        await apiFetchJson('/api/backup/import-settings', {
          method: 'POST',
          body: {
            expectedSettingsVersion: data.settingsVersion,
            config,
          },
        });
        pushToast('تم استيراد الإعدادات بنجاح', 'success');
      }
      setPreviewMode(null);
      setParsedPayload(null);
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إتمام الاستيراد', 'danger');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className="space-y-4 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
          المراتب الـ 39 والنسخ الاحتياطي
        </h3>
        <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
          النسخ الاحتياطية خالية تماماً من المفاتيح السرية وكلمات المرور (تحتاج إعادة ربط المصادر بعد
          الاستعادة الكاملة).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy !== null || isOffline}
          onClick={handleExportFullBackup}
          className="tap-target inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
          style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
        >
          <IconDownload size={15} />
          <span>{busy === 'export_backup' ? 'جارٍ التصدير...' : 'تصدير نسخة احتياطية كاملة (JSON)'}</span>
        </button>

        <button
          type="button"
          onClick={handleExportRealms}
          className="tap-target inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        >
          <IconDownload size={15} />
          <span>تصدير المراتب الـ 39 (JSON)</span>
        </button>

        <label
          className="tap-target inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        >
          <IconUpload size={15} />
          <span>استيراد إعدادات فقط</span>
          <input
            type="file"
            accept="application/json"
            disabled={isOffline}
            onChange={(e) => handleFileSelect(e, 'settingsOnly')}
            className="sr-only"
          />
        </label>

        <label
          className="tap-target inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        >
          <IconUpload size={15} />
          <span>استبدال المراتب الـ 39</span>
          <input
            type="file"
            accept="application/json"
            disabled={isOffline}
            onChange={(e) => handleFileSelect(e, 'realms')}
            className="sr-only"
          />
        </label>

        <label
          className="tap-target inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold sm:col-span-2"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--crimson-text)',
          }}
        >
          <IconUpload size={15} />
          <span>استعادة كاملة لمساحة عمل فارغة</span>
          <input
            type="file"
            accept="application/json"
            disabled={isOffline}
            onChange={(e) => handleFileSelect(e, 'restore')}
            className="sr-only"
          />
        </label>
      </div>

      {/* 2-Step Import Preview & Confirmation Dialog */}
      <AppDialog
        open={previewMode !== null}
        onClose={() => {
          setPreviewMode(null);
          setParsedPayload(null);
        }}
        title="معاينة وتأكيد الاستيراد"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setPreviewMode(null);
                setParsedPayload(null);
              }}
              className="tap-target rounded-xl border px-4 py-2 text-sm"
              style={{
                borderColor: 'var(--hairline-strong)',
                background: 'var(--surface-lift)',
                color: 'var(--ink)',
              }}
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={busy !== null || saving || isOffline || (needsConsent && !acknowledged)}
              onClick={confirmImport}
              className="tap-target rounded-xl px-5 py-2 text-sm font-semibold"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              {busy ? 'جارٍ التطبيق...' : 'تأكيد الاستيراد'}
            </button>
          </>
        }
      >
        <p className="m-0 text-sm leading-relaxed" style={{ color: 'var(--ink)' }}>
          {previewSummary}
        </p>
        {needsConsent && (
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-11 shrink-0" checked={acknowledged}
              onChange={e => setAcknowledged(e.target.checked)} />
            أوافق على استيراد الإعدادات رغم وجود تعديلات غير محفوظة. ستبقى المسودة للمراجعة بعد الاستيراد.
          </label>
        )}
      </AppDialog>
    </section>
  );
}
