'use client';

import dynamic from 'next/dynamic';
import { memo, useCallback, useState, useSyncExternalStore } from 'react';
import { VaultBoundary } from '../vault/VaultBoundary';
import { ActionFxOverlay } from './ActionFxOverlay';
import { CommandPalette } from '../overlays/CommandPalette';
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
import { ShopCatalogProvider } from '../shop/use-shop-catalog';
import { ShopView } from '@/client/components/shop/ShopView';
import { useKeyboardShortcuts } from '@/client/hooks/use-keyboard-shortcuts';
import { useCultivationData, useCultivationUi, useCultivationToasts } from '@/client/store/cultivation-provider';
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
  const { data, loading, loadError, triggerSync, refreshBootstrap, isOffline } = useCultivationData();
  const { activeTab, setActiveTab, atlasOpen, toggleAtlas, overlay, setOverlay, visitedTabs, discardVersion } = useCultivationUi();

  const inline = useSyncExternalStore(subscribeWidth, () => matchMedia(desktop).matches, () => false);

  const handleShortcut = useCallback(
    (action: ShortcutAction) => {
      if (action === 'close:overlay') {
        if (overlay) setOverlay(null);
        else if (atlasOpen) toggleAtlas();
        return;
      }
      if (action === 'toggle:palette' && (!overlay || overlay === 'palette') && !atlasOpen) {
        setOverlay(overlay ? null : 'palette');
        return;
      }
      if (overlay || atlasOpen) return;
      const tab = APP_TABS.find(item => action === 'nav:' + item.id);
      if (tab) return setActiveTab(tab.id);
      switch (action) {
        case 'open:manual':
          if (!isOffline) setOverlay('manual');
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
    [setActiveTab, setOverlay, triggerSync, toggleAtlas, overlay, atlasOpen, isOffline]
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
        <main className={inline ? 'pb-8' : 'pb-[calc(var(--dock-height,6rem)+1rem)]'}>
          <ShopCatalogProvider>
            {APP_TABS.map(({ id }) => visitedTabs.has(id) && (
              <div key={id} hidden={id !== activeTab} inert={id !== activeTab}>
                {id === 'world' ? <InnerWorldView isActive={activeTab === 'world' && !vaultOpen} />
                  : <HotTab tab={id} key={id === 'settings' ? discardVersion : id} />}
              </div>
            ))}
          </ShopCatalogProvider>
        </main>

        <ToastHost />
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
      {overlay === 'palette' && <CommandPalette />}
      <ActionFxOverlay />
    </div>
    <VaultBoundary onOpenChange={setVaultOpen} />
    </>
  );
}

const HotTab = memo(function HotTab({ tab }: { tab: Exclude<typeof APP_TABS[number]['id'], 'world'> }) {
  switch (tab) {
    case 'sanctum': return <><SkyHero /><SanctumView /></>;
    case 'sect': return <SectHallView />;
    case 'shop': return <ShopView />;
    case 'ledger': return <LedgerView />;
    case 'settings': return <SettingsView />;
  }
});

function ToastHost() {
  const { toasts, dismissToast } = useCultivationToasts();
  if (!toasts.length) return null;
  return (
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
          <span>{t.text.split(/([+-]?\d[\d.,/]*(?:\s*(?:Qi|%))?|[×x]\d[\d.,]*|[A-Za-z][A-Za-z0-9._-]*)/g).map((part, index) =>
            index % 2 ? <bdi dir="ltr" key={index}>{part}</bdi> : part)}</span>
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
  );
}
