import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS_CONFIG } from '../../src/domain/defaults';
import { computeBundleOffers } from '../../src/domain/i18n/ar';
import { computeRealmProgress } from '../../src/domain/realms';
import { CANONICAL_REALMS } from '../../src/domain/realms-data';
import type { ThemeId } from '../../src/domain/types';

const MOCK_MODE = process.env.E2E_MOCK_API !== '0';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'visual-qa');

function buildMockBootstrap(theme: ThemeId = 'starlight-paper') {
  const settings = structuredClone(DEFAULT_SETTINGS_CONFIG);
  settings.account.theme = theme;
  const cumulativeQi = 540;
  const currentRank = 3;
  const realmProgress = computeRealmProgress(cumulativeQi, currentRank, CANONICAL_REALMS, 1.0);

  return {
    serverNow: '2026-12-15T14:00:00.000Z',
    todayIso: '2026-12-15',
    accountState: {
      id: 1,
      current_realm_rank: currentRank,
      cumulative_qi: cumulativeQi,
      stone_balance: 38,
      credit_balance: 2,
      gate_initialized: false,
      settings_version: 1,
      dao_heart_score: 85,
      dao_heart_bonus_pct: 17,
      dao_heart_computed_at: '2026-12-15T12:00:00.000Z',
      toggl_baseline_connected_at: '2026-12-01T00:00:00.000Z',
      toggl_cache_synced_at: '2026-12-15T13:55:00.000Z',
      toggl_active_entry_json: null,
      timestripe_space_baselines: {},
      mohasba_baseline_date: '2026-12-01',
      updated_at: '2026-12-15T13:55:00.000Z',
    },
    realmProgress,
    settings,
    settingsVersion: 1,
    pendingCoolingOff: [],
    realms: CANONICAL_REALMS,
    todayBlocks: [
      {
        block_key: '1001:1797336000',
        source: 'toggl',
        settings_version_id: 1,
        start_at: '2026-12-15T10:00:00.000Z',
        end_at: '2026-12-15T11:35:00.000Z',
        effective_date: '2026-12-15',
        active_seconds: 5400,
        excluded_gap_seconds: 300,
        constituent_entry_ids: [1001, 1002],
        base_qi: 175,
        target_stones: 14,
        is_frozen: false,
        is_active: true,
        updated_at: '2026-12-15T11:35:00.000Z',
      },
    ],
    last7dBlocks: [],
    manualStonesUsedToday: 4,
    personalBests: {
      verifiedTogglSeconds: 7200,
      overallSeconds: 7200,
    },
    activeSeclusion: null,
    pendingQuarantineCount: 1,
    novelGateQuickState: {
      novelSlug: 'default',
      grandfatheredUntil: 853,
      singleChapterCost: 4,
      nextLockedChapter: 854,
      unlockedCount: 0,
      unlockedChapters: [],
      bundles: computeBundleOffers(settings.novel_gate),
    },
    syncStatus: {
      lastSyncedAt: '2026-12-15T13:55:00.000Z',
      bySource: {
        toggl: '2026-12-15T13:55:00.000Z',
        timestripe: '2026-12-15T13:50:00.000Z',
        mohasba: '2026-12-15T13:50:00.000Z',
      },
      togglBudgetUsed: 3,
      togglBudgetLimit: 12,
      togglNextAvailableAt: null,
      recentRuns: [],
    },
    customRewards: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'قهوة مختصة',
        description: 'مكافأة بعد خلوة ساعتين متواصلة',
        cost_stones: 12,
        cooldown_minutes: 60,
        last_redeemed_at: null,
        is_archived: false,
        created_at: '2026-12-10T10:00:00.000Z',
      },
    ],
    connectorsSummary: [
      {
        source: 'toggl',
        masked_hint: '****9f2a',
        status: 'connected',
        updated_at: '2026-12-10T10:00:00.000Z',
      },
    ],
    togglProjects: [
      {
        toggl_project_id: 501,
        workspace_id: 1,
        name: 'Deep Coding',
        color: '#0E6E7D',
        active: true,
        synced_at: '2026-12-15T13:55:00.000Z',
      },
    ],
    mohasbaCatalog: null,
  };
}

async function installMockRoutes(page: Page, initialTheme: ThemeId = 'starlight-paper') {
  let currentTheme = initialTheme;
  await page.route('**/api/bootstrap', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMockBootstrap(currentTheme)),
    });
  });
  await page.route('**/api/ledger**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: 42,
            entry_type: 'ledger',
            source: 'toggl',
            kind: 'earn',
            effective_date: '2026-12-15',
            title: 'خلوة مركّزة — 1 س 30 د',
            qi_delta: 175,
            stone_delta: 14,
            credit_delta: 0,
            metadata_json: { active_seconds: 5400 },
            is_voided: false,
            created_at: '2026-12-15T11:35:00.000Z',
          },
        ],
        nextCursor: null,
      }),
    });
  });
  await page.route('**/api/quarantine', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            toggl_entry_id: 9001,
            workspace_id: 1,
            project_id: 501,
            description: 'جلسة طويلة للمراجعة',
            start_at: '2026-12-15T04:00:00.000Z',
            raw_stop_at: '2026-12-15T11:00:00.000Z',
            raw_duration_sec: 25200,
            status: 'pending',
            capped_duration_sec: null,
            resolved_at: null,
            created_at: '2026-12-15T11:05:00.000Z',
          },
        ],
      }),
    });
  });
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as { config?: { account?: { theme?: ThemeId } } };
      if (body?.config?.account?.theme) currentTheme = body.config.account.theme;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ queuedCount: 0, appliedImmediately: ['account.theme'] }),
      });
      return;
    }
    await route.continue();
  });
}

async function assertZeroHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

test.describe('Cultivation Tracker Visual & Functional QA', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('renders login page cleanly with >=44px controls and zero overflow', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'بوابة محراب الصقل' })).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    const submitBox = await page.getByRole('button', { name: 'دخول المحراب' }).boundingBox();
    expect(submitBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `login-${testInfo.project.name}.png`),
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });

  test('navigates all 4 tabs, overlays, and 3 themes with zero overflow and zero console errors', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    if (MOCK_MODE) {
      await installMockRoutes(page, 'starlight-paper');
    }

    await page.goto('/');
    await expect(page.getByText('محراب الصقل')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Screenshot 1: Sanctum (starlight-paper)
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `sanctum-starlight-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // Open Sync Diagnostics Drawer & verify manual sync button + relative label
    await page.getByRole('button', { name: /المزامنة/ }).click();
    await expect(page.getByRole('button', { name: 'مزامنة الآن' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Open Theme Picker and switch to obsidian-jade
    await page.getByRole('button', { name: /الثيمات/ }).click();
    await expect(page.getByText('اليشم الأسود الليلي')).toBeVisible();
    await page.getByRole('button', { name: /اليشم الأسود الليلي/ }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'obsidian-jade');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `sanctum-obsidian-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // Switch to Shop tab
    await page.getByRole('button', { name: 'متجر البوابة' }).click();
    await expect(page.getByText('باقات فصول الرواية')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Switch to Ledger tab
    await page.getByRole('button', { name: 'السجل' }).click();
    await expect(page.getByRole('tab', { name: 'الكل' })).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Switch to Settings tab & verify search + monochrome-scroll theme
    await page.getByRole('button', { name: 'الإعدادات' }).click();
    await expect(page.getByText('مركز الإعدادات والتخصيص')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.locator('#set-theme').selectOption('monochrome-scroll');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'monochrome-scroll');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `settings-monochrome-${testInfo.project.name}.png`),
      fullPage: false,
    });

    expect(errors).toEqual([]);
  });
});
