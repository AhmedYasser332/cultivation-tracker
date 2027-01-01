'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationUi, useCultivationData } from '@/client/store/cultivation-provider';
import type { QuarantineRow } from '@/client/types/bootstrap';
import { formatDurationAr } from '@/domain/i18n/ar';

export function QuarantineDrawer() {
  const { overlay, setOverlay } = useCultivationUi();
  const { refreshBootstrap, pushToast, playFeedbackSound } = useCultivationData();
  const [items, setItems] = useState<QuarantineRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [capInputs, setCapInputs] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetchJson<{ items: QuarantineRow[] }>('/api/quarantine');
      setItems(res.items ?? []);
      const defaults: Record<number, string> = {};
      for (const it of res.items ?? []) {
        defaults[it.toggl_entry_id] = String(Math.min(180, Math.floor(it.raw_duration_sec / 60)));
      }
      setCapInputs(defaults);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحميل الحجر الصحي', 'danger');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (overlay !== 'quarantine') return;
    let cancelled = false;
    apiFetchJson<{ items: QuarantineRow[] }>('/api/quarantine')
      .then((res) => {
        if (cancelled) return;
        setItems(res.items ?? []);
        const defaults: Record<number, string> = {};
        for (const it of res.items ?? []) {
          defaults[it.toggl_entry_id] = String(Math.min(180, Math.floor(it.raw_duration_sec / 60)));
        }
        setCapInputs(defaults);
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast(err instanceof Error ? err.message : 'تعذر تحميل الحجر الصحي', 'danger');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [overlay, pushToast]);

  if (overlay !== 'quarantine') return null;

  async function resolve(item: QuarantineRow, action: 'approve' | 'cap' | 'dismiss') {
    if (busyId !== null) return;
    setBusyId(item.toggl_entry_id);
    try {
      const capMin = Math.max(1, Math.round(Number(capInputs[item.toggl_entry_id]) || 60));
      await apiFetchJson(`/api/quarantine/${item.toggl_entry_id}/resolve`, {
        method: 'POST',
        body: {
          action,
          expectedStatus: 'pending',
          ...(action === 'cap' ? { cappedDurationMinutes: capMin } : {}),
        },
        idempotencyIntent: `quarantine:${item.toggl_entry_id}:${action}:${capMin}`,
      });
      if (action !== 'dismiss') playFeedbackSound();
      pushToast(
        action === 'dismiss'
          ? 'تم تجاهل الجلسة المنسية'
          : action === 'cap'
            ? `تم اعتماد الجلسة بسقف ${capMin} دقيقة`
            : 'تم اعتماد الجلسة بالكامل',
        'success'
      );
      await Promise.all([loadItems(), refreshBootstrap(true)]);
    } catch (err) {
      if (err instanceof ApiRequestError && err.payload.error === 'SYNC_IN_PROGRESS') {
        pushToast('توجد مزامنة جارية حالياً — أعد المحاولة بعد لحظات', 'warning');
      } else {
        pushToast(err instanceof Error ? err.message : 'تعذر حسم عنصر الحجر الصحي', 'danger');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="صندوق الحجر الصحي للجلسات الطويلة"
      subtitle="جلسات Toggl التي تجاوزت الحد الاحترازي (مثلاً مؤقت منسي) تُحجز هنا لحماية التوازن حتى تراجعها."
      maxWidth={640}
    >
      {loading ? (
        <div className="py-8 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
          جارٍ تحميل الجلسات المعلّقة...
        </div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
          صندوق الحجر الصحي فارغ — كل جلساتك سليمة.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const rawMin = Math.max(1, Math.round(item.raw_duration_sec / 60));
            return (
              <div
                key={item.toggl_entry_id}
                className="rounded-2xl border p-4"
                style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                      {item.description || 'جلسة بدون وصف'}
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                      <bdi dir="ltr" className="tabular">
                        {new Date(item.start_at).toLocaleString('ar-EG-u-nu-latn', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </bdi>
                    </div>
                  </div>
                  <span
                    className="tabular rounded-lg px-2.5 py-1 text-xs font-bold"
                    style={{ background: 'var(--crimson-wash)', color: 'var(--crimson-text)' }}
                  >
                    {formatDurationAr(item.raw_duration_sec)}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => resolve(item, 'approve')}
                    className="tap-target rounded-xl px-3.5 py-2 text-xs font-semibold"
                    style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                  >
                    اعتماد كامل
                  </button>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={rawMin}
                      value={capInputs[item.toggl_entry_id] ?? '120'}
                      onChange={(e) =>
                        setCapInputs((prev) => ({
                          ...prev,
                          [item.toggl_entry_id]: e.target.value,
                        }))
                      }
                      aria-label="المدة المعتمدة بالدقائق"
                      className="tap-target tabular w-20 rounded-xl border px-2 text-center text-xs"
                      style={{
                        background: 'var(--surface-lift)',
                        borderColor: 'var(--hairline-strong)',
                        color: 'var(--ink)',
                      }}
                    />
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => resolve(item, 'cap')}
                      className="tap-target rounded-xl border px-3 py-2 text-xs font-semibold"
                      style={{
                        background: 'var(--surface-lift)',
                        borderColor: 'var(--hairline-strong)',
                        color: 'var(--ink)',
                      }}
                    >
                      تقليم (د)
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => resolve(item, 'dismiss')}
                    className="tap-target rounded-xl border px-3.5 py-2 text-xs font-semibold"
                    style={{
                      background: 'var(--crimson-wash)',
                      borderColor: 'var(--crimson-border)',
                      color: 'var(--crimson-text)',
                    }}
                  >
                    تجاهل (مؤقت منسي)
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppDialog>
  );
}
