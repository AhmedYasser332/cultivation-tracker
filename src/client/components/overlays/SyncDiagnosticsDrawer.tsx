'use client';

import { useEffect, useState } from 'react';
import { IconAlert, IconRefresh } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import { formatRelativeSinceAr, formatSignedDelta } from '@/domain/i18n/ar';
import type { ConnectorSource } from '@/domain/types';

const SOURCE_META: Array<{ id: ConnectorSource; label: string }> = [
  { id: 'toggl', label: 'Toggl Track' },
  { id: 'timestripe', label: 'Timestripe' },
  { id: 'mohasba', label: 'محاسبة' },
];

export function SyncDiagnosticsDrawer() {
  const { data, syncing, triggerSync, isOffline } = useCultivationData();
  const { overlay, setOverlay } = useCultivationUi();
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    if (overlay !== 'diagnostics') return;
    const update = () => setNowMs(Date.now());
    update();
    const id = window.setInterval(update, 10_000);
    return () => window.clearInterval(id);
  }, [overlay, data?.syncStatus.lastSyncedAt]);

  if (overlay !== 'diagnostics' || !data) return null;

  const { syncStatus, connectorsSummary } = data;
  const connMap = new Map(connectorsSummary.map((c) => [c.source, c]));
  const lastSyncMs = syncStatus.lastSyncedAt ? Date.parse(syncStatus.lastSyncedAt) : NaN;
  const recentlySynced = Number.isFinite(lastSyncMs) && nowMs > 0 && nowMs - lastSyncMs < 120_000;

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="مركز المزامنة والتشخيص"
      subtitle="مزامنة فورية لمصادر العمل ومراقبة حصة Toggl الشهرية/الساعية"
      maxWidth={620}
    >
      <div className="space-y-5">
        {/* Prominent Manual Sync Button + Relative Last Sync Directly Underneath */}
        <div
          className="rounded-2xl border p-4 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <button
            type="button"
            disabled={syncing || isOffline}
            onClick={() => triggerSync()}
            className="tap-target inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            <IconRefresh size={17} className={syncing ? 'animate-spin' : ''} />
            <span>{syncing ? 'جارٍ المزامنة الآن...' : 'مزامنة الآن'}</span>
          </button>
          <div className="mt-2 text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
            {formatRelativeSinceAr(syncStatus.lastSyncedAt)}
          </div>
          {recentlySynced ? (
            <div
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
              style={{
                background: 'var(--gold-wash)',
                borderColor: 'var(--gold-border)',
                color: 'var(--gold)',
              }}
            >
              <IconAlert size={13} />
              <span>
                تمت مزامنة حديثة خلال آخر دقيقتين — يمكنك المزامنة مجدداً مع مراعاة حصة Toggl (
                <bdi dir="ltr" className="tabular">
                  {syncStatus.togglBudgetUsed}/{syncStatus.togglBudgetLimit}
                </bdi>
                ).
              </span>
            </div>
          ) : null}
        </div>

        {/* Toggl Quota Meter */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
        >
          <div>
            <div className="font-semibold" style={{ color: 'var(--ink)' }}>
              حصة Toggl Track الساعية
            </div>
            <div style={{ color: 'var(--ink-muted)' }}>
              حد الأمان الصارم 12 طلباً/ساعة (الكرون يتوقف عند 8 لإبقاء 4 للمزامنة اليدوية)
            </div>
          </div>
          <div className="tabular text-end">
            <div className="text-base font-bold" style={{ color: 'var(--jade)' }}>
              <bdi dir="ltr">
                {syncStatus.togglBudgetUsed} / {syncStatus.togglBudgetLimit}
              </bdi>
            </div>
            {syncStatus.togglNextAvailableAt ? (
              <div className="text-[11px]" style={{ color: 'var(--crimson-text)' }}>
                تتجدد عند{' '}
                <bdi dir="ltr">
                  {new Date(syncStatus.togglNextAvailableAt).toLocaleTimeString('ar-EG-u-nu-latn', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </bdi>
              </div>
            ) : null}
          </div>
        </div>

        {/* Per-Source Status & Single-Source Trigger */}
        <div className="space-y-2">
          <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            حالة المصادر المتصلة
          </h3>
          {SOURCE_META.map((src) => {
            const conn = connMap.get(src.id);
            const lastTs = syncStatus.bySource[src.id];
            const enabledWithoutKey =
              src.id === 'timestripe' &&
              data.settings.timestripe.enabled &&
              conn?.status !== 'connected';
            const needsReconnect = conn?.status === 'needs_reconnect' || enabledWithoutKey;
            return (
              <div
                key={src.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ink)' }}>
                    <span>{src.label}</span>
                    {conn?.masked_hint ? (
                      <span style={{ color: 'var(--ink-muted)' }}>
                        (<bdi dir="ltr">{conn.masked_hint}</bdi>)
                      </span>
                    ) : null}
                    {needsReconnect ? (
                      <span
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px]"
                        style={{ background: 'var(--crimson-wash)', color: 'var(--crimson-text)' }}
                      >
                        <IconAlert size={11} />
                        تحتاج إعادة ربط
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                    {formatRelativeSinceAr(lastTs)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {src.id === 'mohasba' && needsReconnect ? (
                    <button
                      type="button"
                      onClick={() => setOverlay('mohasbaReconnect')}
                      className="tap-target rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ background: 'var(--crimson)', color: '#FFFFFF' }}
                    >
                      إعادة ربط
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={syncing || isOffline}
                    onClick={() => triggerSync([src.id])}
                    className="ct-lift-btn tap-target rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    مزامنة
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Recent Runs */}
        <div className="space-y-2">
          <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            آخر عمليات المزامنة
          </h3>
          {syncStatus.recentRuns.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              لم يتم تسجيل عمليات مزامنة بعد.
            </div>
          ) : (
            <div className="max-h-52 space-y-1.5 overflow-y-auto">
              {syncStatus.recentRuns.map((run) => (
                <div
                  key={run.id}
                  className="ct-row-hover space-y-1 rounded-lg border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--hairline)', background: 'var(--surface-lift)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{run.source}</span>
                      <span style={{ color: 'var(--ink-muted)' }}>
                        ({run.trigger === 'manual' ? 'يدوي' : 'تلقائي'})
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          background:
                            run.status === 'ok'
                              ? 'var(--jade-wash)'
                              : run.status === 'error' || run.status === 'needs_reconnect'
                                ? 'var(--crimson-wash)'
                                : 'var(--gold-wash)',
                          color:
                            run.status === 'ok'
                              ? 'var(--jade)'
                              : run.status === 'error' || run.status === 'needs_reconnect'
                                ? 'var(--crimson-text)'
                                : 'var(--gold)',
                        }}
                      >
                        {run.status}
                      </span>
                    </div>
                    <div className="tabular flex items-center gap-2">
                      {run.qi_delta !== 0 ? (
                        <span style={{ color: 'var(--jade)' }}>
                          <bdi dir="ltr">{formatSignedDelta(run.qi_delta, 'Qi')}</bdi>
                        </span>
                      ) : null}
                      {run.stone_delta !== 0 ? (
                        <span style={{ color: 'var(--gold)' }}>
                          <bdi dir="ltr">{formatSignedDelta(run.stone_delta, 'حجر')}</bdi>
                        </span>
                      ) : null}
                      <span style={{ color: 'var(--ink-muted)' }}>
                        <bdi dir="ltr">
                          {new Date(run.started_at).toLocaleTimeString('ar-EG-u-nu-latn', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </bdi>
                      </span>
                    </div>
                  </div>
                  {run.error_message || run.error_detail ? (
                    <div
                      dir="ltr"
                      className="break-words rounded-md px-2 py-1 text-[11px]"
                      style={{
                        background: 'var(--crimson-wash)',
                        color: 'var(--crimson-text)',
                      }}
                    >
                      {run.error_message || run.error_detail}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppDialog>
  );
}
