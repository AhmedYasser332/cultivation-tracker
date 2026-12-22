'use client';

import { useCallback, useState } from 'react';
import { IconX } from '@/client/components/icons';
import { InnerWorldView } from '@/client/components/inner-world/InnerWorldView';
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
import { RealmAtlasPanel } from '@/client/components/shell/RealmAtlasPanel';
import { SkyHero } from '@/client/components/shell/SkyHero';
import { ShopView } from '@/client/components/shop/ShopView';
import { useKeyboardShortcuts } from '@/client/hooks/use-keyboard-shortcuts';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { ShortcutAction } from '@/domain/shortcuts';

export function AppShell() {
  const {
    data,
    loading,
    loadError,
    activeTab,
    setActiveTab,
    navPosition,
    cycleAtlasState,
    overlay,
    setOverlay,
    triggerSync,
    refreshBootstrap,
    toasts,
    dismissToast,
  } = useCultivation();

  const [mobileAtlasOpen, setMobileAtlasOpen] = useState(false);

  const handleShortcut = useCallback(
    (action: ShortcutAction) => {
      switch (action) {
        case 'nav:sanctum':
          setActiveTab('sanctum');
          break;
        case 'nav:inner-world':
          setActiveTab('inner-world');
          break;
        case 'nav:sect':
          setActiveTab('sect');
          break;
        case 'nav:shop':
          setActiveTab('shop');
          break;
        case 'nav:ledger':
          setActiveTab('ledger');
          break;
        case 'nav:settings':
          setActiveTab('settings');
          break;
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
          cycleAtlasState();
          break;
        case 'open:help':
          setOverlay('shortcuts');
          break;
        case 'close:overlay':
          if (overlay) setOverlay(null);
          else if (mobileAtlasOpen) setMobileAtlasOpen(false);
          break;
      }
    },
    [setActiveTab, setOverlay, triggerSync, cycleAtlasState, overlay, mobileAtlasOpen]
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
    <div className="flex min-h-dvh w-full">
      {/* Desktop Sticky Right-Aligned Realm Atlas Spine (in RTL, first flex item sits on the right) */}
      <RealmAtlasPanel variant="desktop" />

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {navPosition === 'top' ? <PrimaryNav position="top" /> : null}

        <SkyHero
          mobileAtlasOpen={mobileAtlasOpen}
          onToggleMobileAtlas={() => setMobileAtlasOpen((v) => !v)}
        />

        {/* Mobile Collapsible Sky Atlas Strip */}
        {mobileAtlasOpen ? (
          <div className="lg:hidden">
            <RealmAtlasPanel variant="mobile" />
          </div>
        ) : null}

        <main
          className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 sm:px-6"
          style={{
            paddingBottom: navPosition === 'bottom' ? '28px' : '48px',
          }}
        >
          {activeTab === 'sanctum' ? <SanctumView /> : null}
          {activeTab === 'inner-world' ? <InnerWorldView /> : null}
          {activeTab === 'sect' ? <SectHallView /> : null}
          {activeTab === 'shop' ? <ShopView /> : null}
          {activeTab === 'ledger' ? <LedgerView /> : null}
          {activeTab === 'settings' ? <SettingsView /> : null}
        </main>

        {/* Toast Notifications anchored in compact end-aligned slot clear of header & bottom dock */}
        {toasts.length > 0 ? (
          <div
            aria-live="polite"
            className="pointer-events-none fixed end-4 top-4 z-50 flex w-[min(320px,calc(100vw-2rem))] flex-col gap-2"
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
                  className="ct-surface-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                >
                  <IconX size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {navPosition === 'bottom' ? <PrimaryNav position="bottom" /> : null}
      </div>

      {/* Global Overlays */}
      <BreakthroughModal />
      <ManualEntryModal />
      <QuarantineDrawer />
      <SyncDiagnosticsDrawer />
      <ThemePickerModal />
      <MohasbaReconnectModal />
      <ShortcutsHelpModal />
    </div>
  );
}
