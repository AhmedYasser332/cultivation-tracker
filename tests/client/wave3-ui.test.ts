import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync, readdirSync } from 'node:fs';
import {
  CultivationProvider, useCultivation, useCultivationData, useCultivationToasts, useCultivationUi,
} from '@/client/store/cultivation-provider';
import { isJump, requiresDiscard, shopCategoryId, visit } from '@/client/store/navigation';
import { resolveKeyboardShortcut } from '@/domain/shortcuts';
import { shortcutAllowed } from '@/client/hooks/use-keyboard-shortcuts';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { CommandPalette } from '@/client/components/overlays/CommandPalette';
import { selectedDay } from '@/client/components/sect/JourneyHeatmap';
import { INITIAL_LEDGER_FILTERS, countActiveLedgerFilters, ledgerChips } from '@/client/components/ledger/LedgerFilterBar';
import { reviewChanges, resetSection } from '@/client/components/settings/settings-review';
import { DEFAULT_SETTINGS_CONFIG as defaults } from '@/domain/defaults';
import { createVaultNavigation } from '@/client/vault/volatile-store';
import { settlementLabel, GapChange } from '@/client/components/vault/LedgerPricing';

describe('shell and navigation', () => {
  it('keeps the facade compatible and separates toast messages from data and UI', () => {
    function Probe() {
      const data = useCultivationData();
      const ui = useCultivationUi();
      const toasts = useCultivationToasts();
      const facade = useCultivation();
      expect(facade).toEqual({ ...data, ...ui, ...toasts });
      expect(data).not.toHaveProperty('overlay');
      expect(data).not.toHaveProperty('toasts');
      expect(ui).not.toHaveProperty('data');
      expect(ui).not.toHaveProperty('toasts');
      expect(toasts.pushToast).toBe(data.pushToast);
      expect([...ui.visitedTabs]).toEqual(['sanctum']);
      return createElement(CommandPalette);
    }
    const markup = renderToStaticMarkup(createElement(CultivationProvider, null, createElement(Probe)));
    expect(markup).toContain('<dialog');
    expect(markup).toContain('data-command-palette');
    expect(markup).toContain('الإعدادات · المصادر والربط');
    expect(markup).toContain('مركز تشخيص المزامنة');
  });

  it('distinguishes a return from a jump to an already mounted tab', () => {
    const tabs = visit(visit(new Set(['sanctum']), 'world'), 'shop');
    expect([...tabs]).toEqual(['sanctum', 'world', 'shop']);
    expect(visit(tabs, 'world')).toBe(tabs);
    expect(isJump({ tab: 'shop' })).toBe(false);
    expect(isJump({ tab: 'shop', shopSubTab: 'inventory' })).toBe(true);
    expect(shopCategoryId('chapter_packs')).toBe(1);
    expect(isJump({ tab: 'ledger', ledgerDatePreset: 'today' })).toBe(true);
    expect(isJump({ tab: 'settings', settingsSection: 'connectors' })).toBe(true);
  });

  it('defers navigation out of dirty settings without blocking section jumps', () => {
    expect(requiresDiscard(true, { tab: 'shop', shopSubTab: 'inventory' })).toBe(true);
    expect(requiresDiscard(true, { tab: 'settings', settingsSection: 'gate' })).toBe(false);
    expect(requiresDiscard(false, { tab: 'world' })).toBe(false);
    const source = readFileSync('src/client/store/cultivation-provider.tsx', 'utf8');
    expect(source).not.toContain('window.confirm(');
    expect(source).toContain('<AppDialog open={!!pending}');
    const props = {
      open: true, cinematic: true, title: 'اختراق', children: 'اختراق', onClose() {},
    };
    const html = renderToStaticMarkup(createElement(AppDialog, props));
    expect(html).toContain('aria-modal="false"');
  });

  it.each(['ctrlKey', 'metaKey'])('uses physical KeyK with %s and respects guards', modifier => {
    const event = { code: 'KeyK', key: 'ن', ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false };
    expect(resolveKeyboardShortcut(event)).toBeNull();
    expect(resolveKeyboardShortcut({ ...event, [modifier]: true })).toBe('toggle:palette');
    expect(resolveKeyboardShortcut({ ...event, [modifier]: true, altKey: true })).toBeNull();
    expect(shortcutAllowed('toggle:palette', true, false, false)).toBe(false);
    expect(shortcutAllowed('toggle:palette', false, true, false)).toBe(false);
    expect(shortcutAllowed('toggle:palette', true, true, true)).toBe(true);
    expect(shortcutAllowed('nav:world', true, true, true)).toBe(false);
  });
});

it('resolves a selected day against refreshed totals', () => {
  const old = { date: '2027-01-01', activeSeconds: 0, level: 0, hasBreakthrough: false, wasPenalized: false } as const;
  const fresh = { ...old, activeSeconds: 3600 };
  expect(selectedDay([fresh, { ...old, date: '2027-01-02' }], old.date)).toBe(fresh);
  expect(selectedDay([], old.date)).toBeNull();
});

it('removes exactly one ledger filter per chip, including individual sources', () => {
  const f = { ...INITIAL_LEDGER_FILTERS, sources: ['shop', 'sect'], search: 'خلوة', datePreset: 'custom' as const,
    projectId: 5, dateFrom: '2027-01-01', direction: 'earn' as const, resource: 'qi' as const, breakthroughOnly: true };
  expect(countActiveLedgerFilters(f)).toBe(8);
  const chips = ledgerChips(f);
  expect(chips[0]!.next.sources).toEqual(['sect']);
  for (const chip of chips) expect(countActiveLedgerFilters(chip.next)).toBe(7);
  expect(chips.find(chip => chip.next.datePreset === 'all')!.next.dateFrom).toBe('');
});

it('uses gate initialization and economic direction for the settings review', () => {
  const updated = structuredClone(defaults);
  updated.novel_gate.single_chapter_cost--;
  updated.account.sound_enabled = !defaults.account.sound_enabled;
  expect(reviewChanges(defaults, updated, true).filter(x => x.delayed).map(x => x.path))
    .toEqual(['novel_gate.single_chapter_cost']);
  expect(reviewChanges(defaults, updated, false).some(x => x.delayed)).toBe(false);
  expect(reviewChanges(updated, defaults, true).some(x => x.delayed)).toBe(false);
});

it('resets only the fields controlled by a section across shared Toggl settings', () => {
  const updated = structuredClone(defaults);
  updated.toggl.project_weights = { '44': 3 };
  updated.toggl.micro_break_grace_minutes++;
  updated.toggl.ice_breaker_stones++;
  const reset = resetSection(updated, 'connectors');
  expect(reset.toggl.project_weights).toEqual(defaults.toggl.project_weights);
  expect(reset.toggl.micro_break_grace_minutes).toBe(updated.toggl.micro_break_grace_minutes);
  expect(reset.toggl.ice_breaker_stones).toBe(updated.toggl.ice_breaker_stones);
  expect(reviewChanges(defaults, reset, true).map(c => c.section).sort()).toEqual(['seclusion', 'sect_tribulation']);
});

it('keeps history navigation within one lease and rejects late updates after wipe', () => {
  const store = createVaultNavigation();
  const blank = store.get();
  store.patch({ activeSubTab: 'analytics', selectedHabitId: 'one', scopeAll: false, month: '2027-01',
    status: 'claimed', datePreset: '7d', searchInput: 'خاص', selectedKinds: ['daily'] });
  const history = store.get();
  store.patch({ activeSubTab: 'live' });
  store.patch({ activeSubTab: 'analytics' });
  expect(store.get()).toEqual(history);
  store.wipe();
  store.patch(history);
  expect(store.get()).toEqual(blank);
  for (const dir of ['src/client/vault', 'src/client/components/vault']) {
    for (const file of readdirSync(dir)) {
      expect(readFileSync(dir + '/' + file, 'utf8')).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    }
  }
});

it('prioritizes reversed settlements and avoids claiming growth at an unchanged apex gap', () => {
  expect(settlementLabel({ voidedAt: 'now', claimedAt: 'then', settled: {
    reversedByEventId: 'event', minted: { qi: 0, stones: 0, essence: 4, contribution: 0 },
  } })).toBe('مستلم ثم معكوس');
  const html = renderToStaticMarkup(createElement(GapChange, { event: {
    fromGap: 50, toGap: 50, fromRank: 38, toRank: 39, id: 1, realmNameAr: '', reachedAt: '', localDay: '',
  } }));
  expect(html).toContain('القمة');
  expect(html).not.toContain('زادت');
});
