'use client';

import { useState, type FormEvent } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';

export function MohasbaReconnectModal() {
  const { data, refreshBootstrap, pushToast } = useCultivationData();
  const { overlay, setOverlay } = useCultivationUi();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (overlay !== 'mohasbaReconnect' || !data) return null;

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!data || saving || !username.trim() || !password) return;
    setSaving(true);
    try {
      await apiFetchJson('/api/settings/connectors/mohasba/test', {
        method: 'POST',
        body: {
          baseUrl: data.settings.mohasba.base_url,
          username: username.trim(),
          password,
          baselineMode: 'today',
        },
      });
      pushToast('تم تجديد اتصال محاسبة بنجاح', 'success');
      setPassword('');
      setOverlay(null);
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'فشل تسجيل الدخول إلى محاسبة', 'danger');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="إعادة ربط موقع محاسبة"
      subtitle="انتهت صلاحية رمز جهاز محاسبة — أعد تسجيل الدخول لإصدار رمز جديد دون المساس بتاريخك."
      footer={
        <>
          <button
            type="button"
            onClick={() => setOverlay(null)}
            className="tap-target rounded-xl border px-4 py-2 text-sm"
            style={{
              borderColor: 'var(--hairline-strong)',
              background: 'var(--surface-lift)',
              color: 'var(--ink)',
            }}
          >
            لاحقاً
          </button>
          <button
            type="submit"
            form="mohasba-reconnect-form"
            disabled={saving || !username.trim() || !password}
            className="tap-target rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {saving ? 'جارٍ الاتصال...' : 'إعادة الربط'}
          </button>
        </>
      }
    >
      <form id="mohasba-reconnect-form" onSubmit={onSubmit} className="space-y-4">
        <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
          الخادم: <bdi dir="ltr">{data.settings.mohasba.base_url}</bdi>
        </div>
        <div>
          <label htmlFor="mhs-re-user" className="mb-1 block text-xs font-semibold">
            اسم المستخدم أو البريد في محاسبة
          </label>
          <input
            id="mhs-re-user"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>
        <div>
          <label htmlFor="mhs-re-pass" className="mb-1 block text-xs font-semibold">
            كلمة المرور
          </label>
          <input
            id="mhs-re-pass"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>
      </form>
    </AppDialog>
  );
}
