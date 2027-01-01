'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { VaultBoundary } from '../vault/VaultBoundary';
import { ActionFxOverlay } from './ActionFxOverlay';
import { IconX } from '@/client/components/icons';
import { LedgerView } from '@/client/components/ledger/LedgerView';
import { BreakthroughModal } from '@/client/components/overlays/BreakthroughModal';
import { ManualEntryModal } from '@/client/components/overlays/ManualEntryModal';
import { MohasbaReconnectModal } from '@/client/components/overlays/MohasbaReconnectModal';
import { QuarantineDrawer } from '@/client/components/overlays/QuarantineDrawer';
import { ShortcutsHelpModal } from '@/client/components/overlays/ShortcutsHelpModal';
import { SyncDiagnosticsDrawer } from '@/client/components/overlays/SyncDiagnosticsDrawer';
import { ThemePickerModal } from '@/client/components/overlays/ThemePickerModal';
import { SanctumView } from '@/client/components/sanctum/SanctumView';
import { SectHallView } from '@/client/components/sect/SectHallView';
import { SettingsView } from '@/client/components/settings/SettingsView';
import { PrimaryNav } from '@/client/components/shell/PrimaryNav';
import { CompactHeader } from './CompactHeader';
import { AtlasDrawer } from './AtlasDrawer';
import { SkyHero } from '@/client/components/shell/SkyHero';
import { ShopView } from '@/client/components/shop/ShopView';
import { useKeyboardShortcuts } from '@/client/hooks/use-keyboard-shortcuts';
import { useCultivation } from '@/client/store/cultivation-provider';
import { APP_TABS, type ShortcutAction } from '@/domain/shortcuts';

const InnerWorldView = dynamic(
  () => import('../inner-world/InnerWorldView').then(m => m.InnerWorldView),
  { ssr: false, loading: () => <p role="status">جارٍ فتح العالم الداخلي…</p> }
);

const desktop = '(min-width: 1024px)';
function subscribeWidth(update: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}

export function AppShell() {
  const [vaultOpen, setVaultOpen] = useState(false);
  const shellRef = useCallback((el: HTMLDivElement | null) => {
    if (el) el.inert = vaultOpen;
  }, [vaultOpen]);
  const {
    data,
    loading,
    loadError,
    activeTab,
    setActiveTab,
    atlasOpen,
    toggleAtlas,
    overlay,
    setOverlay,
    triggerSync,
    refreshBootstrap,
    toasts,
    dismissToast,
  } = useCultivation();

  const inline = useSyncExternalStore(subscribeWidth, () => matchMedia(desktop).matches, () => false);

  const handleShortcut = useCallback(
    (action: ShortcutAction) => {
      if (action === 'close:overlay') {
        if (overlay) setOverlay(null);
        else if (atlasOpen) toggleAtlas();
        return;
      }
      if (overlay || atlasOpen) return;
      const tab = APP_TABS.find(item => action === 'nav:' + item.id);
      if (tab) return setActiveTab(tab.id);
      switch (action) {
        case 'open:manual':
          setOverlay('manual');
          break;
        case 'action:sync':
          void triggerSync();
          break;
        case 'open:themes':
          setOverlay('themes');
          break;
        case 'toggle:atlas':
          toggleAtlas();
          break;
        case 'open:help':
          setOverlay('shortcuts');
          break;
      }
    },
    [setActiveTab, setOverlay, triggerSync, toggleAtlas, overlay, atlasOpen]
  );

  useKeyboardShortcuts(handleShortcut);

  if (loading && !data) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4"
        style={{ background: 'var(--sky-bg)', color: 'var(--sky-ink)' }}
      >
        <div
          className="h-10 w-10 animate-spin rounded-full border-2"
          style={{ borderColor: 'var(--sky-border)', borderTopColor: 'var(--sky-accent)' }}
        />
        <div className="text-sm" style={{ color: 'var(--sky-muted)' }}>
          جارٍ فتح محراب الصقل...
        </div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center"
        style={{ background: 'var(--canvas)', color: 'var(--ink)' }}
      >
        <h1 className="m-0 text-2xl font-bold">تعذر تحميل محراب الصقل</h1>
        <p className="m-0 max-w-md text-sm" style={{ color: 'var(--ink-muted)' }}>
          {loadError}
        </p>
        <button
          type="button"
          onClick={() => refreshBootstrap(false)}
          className="tap-target rounded-xl px-5 py-2.5 text-sm font-semibold"
          style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <>
    <div ref={shellRef} aria-hidden={vaultOpen || undefined}
      className="min-h-dvh w-full tabular-nums [overflow-wrap:anywhere]">
      <CompactHeader inline={inline} />
      {loadError && data && (
        <div role="status" className="px-4 text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
          {loadError} <button className="tap-target px-3 underline" onClick={() => void refreshBootstrap(true)}>إعادة التحديث</button>
        </div>
      )}
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6">
        {activeTab === 'sanctum' && <SkyHero />}
        <main className={inline ? 'pb-8' : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'}>
          {activeTab === 'sanctum' && <SanctumView />}
          {activeTab === 'world' && <InnerWorldView />}
          {activeTab === 'sect' ? <SectHallView /> : null}
          {activeTab === 'shop' ? <ShopView /> : null}
          {activeTab === 'ledger' ? <LedgerView /> : null}
          {activeTab === 'settings' ? <SettingsView /> : null}
        </main>

        {/* Toast Notifications anchored in compact end-aligned slot clear of header & bottom dock */}
        {toasts.length > 0 ? (
          <div
            aria-live="polite"
            className="pointer-events-none fixed end-4 top-16 z-[70] flex w-[min(320px,calc(100vw-2rem))] flex-col gap-2"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor:
                    t.tone === 'danger'
                      ? 'var(--crimson-border)'
                      : t.tone === 'success'
                        ? 'var(--jade-border)'
                        : t.tone === 'warning'
                          ? 'var(--gold-border)'
                          : 'var(--hairline-strong)',
                  color: 'var(--ink)',
                  boxShadow: 'var(--shadow)',
                }}
              >
                <span>{t.text}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="إغلاق التنبيه"
                  className="ct-surface-btn tap-target inline-flex shrink-0 items-center justify-center rounded-lg border"
                >
                  <IconX size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

      </div>
      {!inline && <PrimaryNav variant="dock" />}
      {atlasOpen && !vaultOpen && <AtlasDrawer />}

      {/* Global Overlays */}
      <BreakthroughModal />
      <ManualEntryModal />
      <QuarantineDrawer />
      <SyncDiagnosticsDrawer />
      <ThemePickerModal />
      <MohasbaReconnectModal />
      <ShortcutsHelpModal />
      <ActionFxOverlay />
    </div>
    <VaultBoundary onOpenChange={setVaultOpen} />
    </>
  );
}
