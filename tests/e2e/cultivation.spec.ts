import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS_CONFIG } from '../../src/domain/defaults';
import { computeBundleOffers } from '../../src/domain/i18n/ar';
import { evaluateFoundationEligibility } from '../../src/domain/foundation';
import {
  computeCultivatorCensus,
  computeInnerWorldDomains,
  computeThreePathEquilibrium,
  normalizeLandmarksMap,
} from '../../src/domain/inner-world';
import { computeRealmProgress } from '../../src/domain/realms';
import { CANONICAL_REALMS } from '../../src/domain/realms-data';
import { evaluateSectMissions, resolveSectRank } from '../../src/domain/sect';
import { SHOP_CATALOG } from '../../src/domain/shop/catalog';
import type { ShopSnapshot } from '../../src/domain/shop/model';
import type { ThemeId } from '../../src/domain/types';
import { severityPreset } from '../../src/domain/vault/rules';

const MOCK_MODE = process.env.E2E_MOCK_API !== '0';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'visual-qa');
const SAMPLE_HABIT_ID = '11111111-1111-4111-8111-111111111111';

function buildMockBootstrap(theme: ThemeId = 'starlight-paper') {
  const settings = structuredClone(DEFAULT_SETTINGS_CONFIG);
  settings.account.theme = theme;
  const cumulativeQi = 10954;
  const currentRank = 10;
  const realmProgress = computeRealmProgress(cumulativeQi, currentRank, CANONICAL_REALMS, 1.0);
  const landmarks = normalizeLandmarksMap({
    sanctuary_gardens: 2,
    spirit_vein_nexus: 1,
    astral_law_observatory: 1,
    soul_anchor_pavilion: 1,
    cellular_star_net: 0,
    law_equilibrium_dome: 1,
  });
  const domains = computeInnerWorldDomains({
    rank: currentRank,
    daoHeartScore: 82,
    tribulationActive: false,
    landmarks,
  });
  const passives = domains.passives;
  const census = computeCultivatorCensus({
    rank: currentRank,
    primaryBeings: domains.primary.beings,
    cellsBeings: domains.cells.beings,
    spiritVeinLevel: landmarks.spirit_vein_nexus,
  });
  const equilibrium = computeThreePathEquilibrium({
    rank: currentRank,
    daoHeartScore: 82,
    tribulationActive: false,
    landmarks,
  });
  const sectMissions = evaluateSectMissions({
    todayIso: '2026-12-29',
    sectConfig: settings.sect,
    blocks: [
      {
        effective_date: '2026-12-29',
        active_seconds: 5400,
        constituent_entry_ids: [1001, 1002],
      },
    ],
    todayHeavyProjectSeconds: 5400,
    hasPriorityProjectsConfigured: true,
    effectiveDaoHeartScore: 82,
    verifiedPbSeconds: 7200,
    claimedKeys: new Set<string>(),
    bountyScrollActiveToday: false,
  });

  return {
    serverNow: '2026-12-29T10:00:00.000Z',
    todayIso: '2026-12-29',
    authRequired: true,
    effectiveScore: 82,
    effectiveBonusPct: 16.4,
    availableContribution: 747,
    equippedAura: 'jade',
    effectsRevision: 1,
    shopRevision: 1,
    graceMinutes: 7,
    baseMicroBreakGraceMinutes: 7,
    sealPendingHint: true,
    sealWhisperDue: true,
    heartStrainPoints: 0,
    accountState: {
      id: 1,
      current_realm_rank: currentRank,
      cumulative_qi: cumulativeQi,
      stone_balance: 281,
      credit_balance: 3,
      world_essence: 140,
      sect_contribution: 747,
      sect_committed: 0,
      gate_initialized: true,
      settings_version: 1,
      dao_heart_score: 82,
      dao_heart_bonus_pct: 16.4,
      dao_heart_computed_at: '2026-12-29T09:00:00.000Z',
      toggl_baseline_connected_at: '2026-12-01T00:00:00.000Z',
      toggl_cache_synced_at: '2026-12-29T09:55:00.000Z',
      toggl_active_entry_json: null,
      timestripe_space_baselines: {},
      mohasba_baseline_date: '2026-12-01',
      updated_at: '2026-12-29T09:55:00.000Z',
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
        projectName: 'Deep Coding',
        settings_version_id: 1,
        start_at: '2026-12-29T07:00:00.000Z',
        end_at: '2026-12-29T08:35:00.000Z',
        effective_date: '2026-12-29',
        active_seconds: 5400,
        excluded_gap_seconds: 300,
        constituent_entry_ids: [1001, 1002],
        qi_multiplier: 1.85,
        net_qi: 312,
        net_stones: 22,
        is_frozen: false,
        is_active: true,
        updated_at: '2026-12-29T08:35:00.000Z',
      },
    ],
    last7dBlocks: [],
    manualStonesUsedToday: 0,
    personalBests: {
      verifiedTogglSeconds: 7200,
      overallSeconds: 7200,
    },
    activeSeclusion: null,
    pendingQuarantineCount: 0,
    sectSnapshot: {
      sectName: 'طائفة الأفق الهادئ',
      rank: resolveSectRank(747),
      missions: sectMissions,
      claimableCount: sectMissions.filter((m) => m.completed && !m.claimed).length,
      totalClaims: 18,
    },
    innerWorld: {
      landmarks,
      fledglingColorLevel: null,
      immortalPotentialTier: null,
      preferredUnitMode: 'cosmic',
      fledglingCeilingRank: 39,
      immortalCeilingRank: 39,
      foundationGatesEnabled: true,
      refineCostPerDeltaFledgling: 120,
      refineCostPerDeltaImmortal: 220,
      primary: domains.primary,
      cells: domains.cells,
      total: domains.total,
      passives,
      equilibrium,
      weather: {
        id: 'radiant',
        labelAr: 'سماء صافية ومستقرة',
        tone: 'jade',
        descAr: 'تدفق التشي منتظم في العالم الداخلي.',
      },
      census,
      totalCultivators: census.reduce((acc, row) => acc + row.totalCount, 0),
      eligibility: evaluateFoundationEligibility(
        {
          longestBlockMinutes: 120,
          deepTwoHourBlocksCount: 4,
          daoHeart7dAvg: 82,
          totalLandmarkLevels: 6,
          surplusQiAboveRank23: 0,
          cleanTribulation7d: true,
          fledglingColorLevel: null,
        },
        settings.inner_world
      ),
      recentUpgrades: [],
    },
    tribulationStatus: {
      enabled: true,
      dailyMinMinutes: 120,
      todayActiveSeconds: 5400,
      isRestDayToday: false,
      hasLeaveTalismanToday: false,
      hasGraceDayToday: false,
      gracePassesAvailable: 2,
      gracePassMaxBank: 2,
      innerDemonWardActive: false,
      steadfastWardActive: false,
      pausedYesterdayByQuarantine: false,
      yesterdayEvaluation: null,
      recentEvaluations: [],
    },
    novelGateQuickState: {
      novelSlug: 'fantasy-simulator',
      grandfatheredUntil: 535,
      singleChapterCost: 4,
      nextLockedChapter: 536,
      unlockedCount: 0,
      unlockedChapters: [],
      bundles: computeBundleOffers(settings.novel_gate),
    },
    syncStatus: {
      lastSyncedAt: '2026-12-29T09:55:00.000Z',
      bySource: {
        toggl: '2026-12-29T09:55:00.000Z',
        timestripe: '2026-12-29T09:50:00.000Z',
        mohasba: '2026-12-29T09:50:00.000Z',
      },
      togglBudgetUsed: 2,
      togglBudgetLimit: 12,
      togglNextAvailableAt: null,
      recentRuns: [],
    },
    customRewards: [],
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
        synced_at: '2026-12-29T09:55:00.000Z',
      },
    ],
    mohasbaCatalog: null,
  };
}

function buildMockShopSnapshot(): ShopSnapshot {
  return {
    serverNow: '2026-12-29T10:00:00.000Z',
    todayIso: '2026-12-29',
    revision: 1,
    lockRevision: 1,
    locked: true,
    pending: [],
    auras: ['jade'],
    equipped: 'jade',
    inventory: [],
    activeEffects: [],
    archivedItems: [],
    items: SHOP_CATALOG.map((entry, idx) => ({
      itemId: entry.itemId,
      rev: 1,
      category: entry.category,
      version: entry.version,
      price: entry.version.price ?? (entry.itemId === 'pack_1' ? 4 : entry.itemId === 'pack_5' ? 18 : 34),
      settingsVersion: 1,
      fingerprint: `fp-${idx}`,
      delta: { qi: 0, stones: 0, credits: 0, essence: 0, contribution: 0, committed: 0 },
      resolved: entry.version.effect_spec.effects,
      amounts: entry.version.effect_spec.effects.map(() => 100),
      purchasedToday: 0,
      purchasedWeek: 0,
      eligible: true,
      eligibilityCodes: [],
      storable: !['pack_1', 'pack_5', 'pack_10', 'extra_grace', 'dao_title_seal'].includes(entry.itemId) && !entry.itemId.startsWith('aura_'),
      storeEligible: !['pack_1', 'pack_5', 'pack_10', 'extra_grace', 'dao_title_seal'].includes(entry.itemId) && !entry.itemId.startsWith('aura_'),
      storeEligibilityCodes: [],
      inventoryCount: 0,
      nextAt: null,
      held: 0,
      owned: entry.itemId === 'aura_jade',
    })),
  };
}

function buildMockVaultSnapshot() {
  return {
    serverNow: '2026-12-29T10:00:00.000Z',
    todayIso: '2026-12-29',
    covenant: true,
    whisper: true,
    revision: 1,
    pending: [],
    wound: 0,
    habits: [
      {
        id: SAMPLE_HABIT_ID,
        title: 'ختم تجريبي للصمود',
        reasons: ['الحفاظ على التركيز اليومي'],
        rules: severityPreset('heavy'),
        revision: 1,
        zone: 'Africa/Cairo',
        archivedAt: null,
        streakStartedAt: '2026-12-24T08:00:00.000Z',
        pending: { qi: 120, stones: 8, essence: 15, contribution: 20 },
        oldestDueAt: '2026-12-28T08:00:00.000Z',
        bestSeconds: 439200,
        liveSeconds: 439200,
        averageSeconds: 439200,
        cleanSeconds: 439200,
        monthCleanSeconds: 439200,
        cleanRate: 100,
        savedMinor: 0,
        savedMinutes: 300,
        crisis: null,
      },
    ],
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
  await page.route('**/api/shop/catalog', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMockShopSnapshot()),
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
            effective_date: '2026-12-29',
            title: 'خلوة مركّزة — 1 س 30 د',
            qi_delta: 312,
            stone_delta: 22,
            credit_delta: 0,
            metadata_json: { active_seconds: 5400 },
            is_voided: false,
            created_at: '2026-12-29T08:35:00.000Z',
          },
          {
            id: 43,
            entry_type: 'ledger',
            source: 'tribulation',
            kind: 'inner_balance',
            effective_date: '2026-12-29',
            title: 'ثبات ختم داخلي',
            qi_delta: 95,
            stone_delta: 6,
            credit_delta: 0,
            essence_delta: 12,
            contribution_delta: 15,
            metadata_json: {},
            is_voided: false,
            created_at: '2026-12-29T09:00:00.000Z',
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
      body: JSON.stringify({ items: [] }),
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
  await page.route('**/api/vault/open', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        lease: 'a'.repeat(43),
        expiresAt: '2026-12-29T10:03:00.000Z',
        serverNow: '2026-12-29T10:00:00.000Z',
      }),
    });
  });
  await page.route('**/api/vault/close', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ closed: true }),
    });
  });
  await page.route('**/api/vault/read', async (route) => {
    const body = route.request().postDataJSON() as { op?: string };
    if (body?.op === 'touch') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ expiresAt: '2026-12-29T10:03:00.000Z' }),
      });
      return;
    }
    if (body?.op === 'month') {
      const snap = buildMockVaultSnapshot();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          stats: snap.habits[0],
          days: Array.from({ length: 42 }, (_, idx) => ({
            date: `2026-12-${String((idx % 28) + 1).padStart(2, '0')}`,
            state: idx < 28 ? 'clean' : 'future',
            provisional: false,
            counts: { relapse: 0, near: 0, resisted: 0 },
          })),
        }),
      });
      return;
    }
    if (body?.op === 'history') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          events: [],
          runs: [{ id: SAMPLE_HABIT_ID, start: '2026-12-24T08:00:00.000Z', end: null }],
          buckets: [],
          nextCursor: null,
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMockVaultSnapshot()),
    });
  });
}

async function assertZeroHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

test.describe('Cultivation Tracker Wave 3 Visual & Functional QA', () => {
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

  test('navigates all 6 Wave 3 tabs, Shop Effect Composer, and Ledger with zero overflow and zero console errors', async ({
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
    const nav = page.getByRole('navigation', { name: 'التنقل الرئيسي' }).first();
    await expect(nav).toBeVisible();
    await expect(page.getByText('خلوات اليوم')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Verify all 6 nav buttons meet >=44px tap target
    const navButtons = nav.getByRole('button');
    expect(await navButtons.count()).toBe(6);
    for (let i = 0; i < 6; i++) {
      const box = await navButtons.nth(i).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // 1. Sanctum screenshot
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `sanctum-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // 2. World tab
    await nav.getByRole('button', { name: /العالم/ }).click();
    await expect(page.getByText('العالم الداخلي والـ 50 تريليون خلية')).toBeVisible();
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    await assertZeroHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `world-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // 3. Sect tab
    await nav.getByRole('button', { name: /الطائفة/ }).click();
    await expect(page.getByText('طائفة الأفق الهادئ')).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `sect-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // 4. Grand Pavilion Shop tab + Effect Composer
    await nav.getByRole('button', { name: /المتجر/ }).click();
    await expect(page.getByText('حبة جمع التشي')).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `shop-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // Switch to Category 6 and open Effect Composer
    await page.getByRole('tab', { name: /مكافآتي المخصصة/ }).click();
    await page.getByRole('button', { name: /إنشاء مكافأة مخصصة/ }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await page.keyboard.press('Escape');

    // 5. Ledger tab (verify masked inner_balance title)
    await nav.getByRole('button', { name: /السجل/ }).click();
    await expect(page.getByText('ثبات ختم داخلي')).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `ledger-${testInfo.project.name}.png`),
      fullPage: false,
    });

    // 6. Settings tab
    await nav.getByRole('button', { name: /الإعدادات/ }).click();
    await assertZeroHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `settings-${testInfo.project.name}.png`),
      fullPage: false,
    });

    expect(errors).toEqual([]);
  });

  test('Stealth Vault unlocks cleanly via Ctrl+Alt+H and 7-tap, renders all 3 sub-tabs with zero overflow, and panic-hides on Escape', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await installMockRoutes(page, 'obsidian-jade');
    await page.goto('/');
    await expect(page.getByText('خلوات اليوم')).toBeVisible();

    // Locked state: 0 vault dialog, 0 vault keys in storage
    await expect(page.getByRole('dialog', { name: 'أختام الصمود' })).toHaveCount(0);
    const leakedBefore = await page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })
    );
    expect(leakedBefore).not.toMatch(/vault|ختم تجريبي|lease/i);

    // Unlock via Ctrl+Alt+H
    await page.keyboard.press('Control+Alt+KeyH');
    const vaultDialog = page.getByRole('dialog', { name: 'أختام الصمود' });
    await expect(vaultDialog).toBeVisible();
    await expect(vaultDialog.getByText('ختم تجريبي للصمود')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    // Switch across all 3 Vault sub-tabs
    await vaultDialog.getByRole('button', { name: 'السجل والتحليلات' }).click();
    await assertZeroHorizontalOverflow(page);
    await vaultDialog.getByRole('button', { name: 'إعدادات الأختام' }).click();
    await assertZeroHorizontalOverflow(page);

    // Panic hide on Escape -> 0 DOM, 0 storage residue
    await page.keyboard.press('Escape');
    await expect(vaultDialog).toHaveCount(0);
    const leakedAfter = await page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })
    );
    expect(leakedAfter).not.toMatch(/vault|ختم تجريبي|lease/i);

    // Also verify 7 rapid taps at RankBadge coordinates unlock Vault without Atlas staying open
    const badge = page.locator('[data-rank-badge]').first();
    const box = await badge.boundingBox();
    expect(box).not.toBeNull();
    for (let i = 0; i < 7; i++) {
      await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    }
    await expect(vaultDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vaultDialog).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});
