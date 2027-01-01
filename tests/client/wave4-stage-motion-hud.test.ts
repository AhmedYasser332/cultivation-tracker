import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { createShaderFactory } from '@/client/components/inner-world/stage/shaders';
import { isReducedMotionActive } from '@/client/lib/motion';
import { sanitizeReturnTo } from '@/client/lib/return-to';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import { stitchAndScoreSeclusion } from '@/domain/seclusion';
import type { SettingsVersionRow } from '@/domain/types';

const nodeRequire = createRequire(import.meta.url);

interface HudMathApi {
  areProjectsCompatible: (prev: string, next: string, rule: string) => boolean;
  trimSegmentsToSeconds: (
    segments: Array<{ durationSeconds: number; projectName?: string }>,
    maxSeconds: number
  ) => Array<{ durationSeconds: number; projectName: string }>;
  resolveCarryoverSegments: (
    carryoverSeconds: number,
    sources: Array<Array<{ durationSeconds: number; projectName?: string }> | undefined>,
    fallbackProjectName: string
  ) => Array<{ durationSeconds: number; projectName: string }>;
  buildStoppedSegments: (
    priorSegments: Array<{ durationSeconds: number; projectName?: string }> | undefined,
    priorCapSeconds: number,
    totalSeconds: number,
    liveProjectName: string
  ) => Array<{ durationSeconds: number; projectName: string }>;
  resolveEffectiveLastStopped: (
    local: Record<string, unknown> | null,
    cfg: Record<string, unknown> | null,
    nowMs: number,
    grace: unknown,
    domClearedAtMs?: number
  ) => Record<string, unknown> | null;
  computeStitchedCarryover: (
    lastStopped: Record<string, unknown> | null,
    newProjectName: string,
    nowMs: number,
    grace: unknown,
    contextRule: string,
    incomingRawStartMs?: number
  ) => number;
  buildLatestStitchedBlockFromEntries: (
    entries: Array<{ startMs: number; endMs: number; durationSeconds: number; projectName: string }>,
    graceMinutes: number,
    contextRule: string,
    excludeRunning: null,
    config?: Record<string, unknown>
  ) => { totalSeconds: number; segments: Array<{ durationSeconds: number; projectName: string }> } | null;
  computeHudProgress: (params: Record<string, unknown>) => {
    estimatedQi: number;
    estimatedStones: number;
  };
  isTogglTimerPageUrl: (url: string) => boolean;
}

function loadHudMath(): HudMathApi {
  const filePath = path.resolve(process.cwd(), 'extensions/toggl-seclusion-hud/shared/seclusion-math.js');
  return nodeRequire(filePath) as HudMathApi;
}

describe('Wave 4 — 3D Shader Isolation', () => {
  it('creates isolated per-instance shader uniforms so concurrent stages never bleed', () => {
    const stageA = createShaderFactory();
    const stageB = createShaderFactory();

    expect(stageA.shared).not.toBe(stageB.shared);
    expect(stageA.shared.power).not.toBe(stageB.shared.power);
    expect(stageA.shared.qi).not.toBe(stageB.shared.qi);

    const matA = stageA.silk('#12355c');
    const matB = stageB.silk('#12355c');
    expect(matA.uniforms.power).toBe(stageA.shared.power);
    expect(matB.uniforms.power).toBe(stageB.shared.power);
    expect(matA.uniforms.power).not.toBe(matB.uniforms.power);

    stageA.shared.power.value = 1.75;
    stageA.shared.elapsed.value = 0.25;
    stageA.shared.silent.value = 1;
    stageA.shared.qi.value.set('#ff3344');

    expect(stageB.shared.power.value).toBe(0);
    expect(stageB.shared.elapsed.value).toBe(5);
    expect(stageB.shared.silent.value).toBe(0);
    expect(stageB.shared.qi.value.getHexString()).toBe('50ffde');
  });
});

describe('Wave 4 — MotionMode Centralized Resolution', () => {
  it('honors explicit reduced and full modes over system media query', () => {
    expect(isReducedMotionActive('reduced')).toBe(true);
    expect(isReducedMotionActive('full')).toBe(false);
    expect(isReducedMotionActive('system')).toBe(false);
  });
});

describe('Wave 4 — Service Worker Cache Rotation', () => {
  it('prunes static chunks past 120, skips 206 Partial Content, and keeps /api and /login NetworkOnly', async () => {
    const swPath = path.resolve(process.cwd(), 'public/sw.js');
    const swCode = readFileSync(swPath, 'utf8');

    const store = new Map<string, Map<string, { status: number }>>();
    const listeners = new Map<string, (ev: unknown) => void>();
    const makeCache = (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const map = store.get(name)!;
      return {
        addAll: async (urls: string[]) => {
          for (const u of urls) map.set(u, { status: 200 });
        },
        match: async (req: { url: string }) => map.get(req.url),
        put: async (req: { url: string }, res: { status: number }) => {
          if (res.status === 206) throw new TypeError('Partial response (status code 206) is unsupported');
          map.set(req.url, res);
        },
        keys: async () => Array.from(map.keys()).map((url) => ({ url })),
        delete: async (req: { url: string }) => map.delete(req.url),
      };
    };

    const nextResponses = new Map<string, { status: number; ok: boolean; redirected: boolean; clone: () => unknown }>();
    const makeRes = (status: number) => {
      const res = { status, ok: status >= 200 && status < 300, redirected: false, clone: () => res };
      return res;
    };

    const sandbox: Record<string, unknown> = {
      URL,
      Set,
      Promise,
      caches: {
        open: async (name: string) => makeCache(name),
        keys: async () => Array.from(store.keys()),
        delete: async (name: string) => store.delete(name),
        match: async (req: { url: string } | string) => {
          const url = typeof req === 'string' ? req : req.url;
          for (const map of store.values()) {
            if (map.has(url)) return map.get(url);
          }
          return undefined;
        },
      },
      fetch: async (req: { url: string }) => nextResponses.get(req.url) ?? makeRes(200),
      self: {
        location: { origin: 'https://cult.medolingo.me' },
        skipWaiting: () => {},
        clients: { claim: () => {} },
        addEventListener: (name: string, fn: (ev: unknown) => void) => listeners.set(name, fn),
      },
    };
    vm.runInNewContext(swCode, sandbox);

    const onFetch = listeners.get('fetch')!;
    const dispatchFetch = async (urlPath: string, status = 200) => {
      const url = `https://cult.medolingo.me${urlPath}`;
      nextResponses.set(url, makeRes(status));
      let responded: Promise<unknown> | null = null;
      const waits: Array<Promise<unknown>> = [];
      onFetch({
        request: { method: 'GET', url, mode: 'cors' },
        respondWith: (p: Promise<unknown>) => {
          responded = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          waits.push(p);
        },
      });
      if (responded) await responded;
      await Promise.all(waits);
      return Boolean(responded);
    };

    expect(await dispatchFetch('/api/bootstrap', 200)).toBe(false);
    expect(await dispatchFetch('/login', 200)).toBe(false);
    expect(await dispatchFetch('/sounds/water-drop.wav', 206)).toBe(true);
    expect(store.get('cultivation-static-v2')?.size ?? 0).toBe(0);

    for (let i = 0; i < 125; i += 1) {
      await dispatchFetch(`/_next/static/chunks/chunk-${i}.js`, 200);
    }
    const staticEntries = store.get('cultivation-static-v2')!;
    expect(staticEntries.size).toBe(120);
    expect(staticEntries.has('https://cult.medolingo.me/_next/static/chunks/chunk-0.js')).toBe(false);
    expect(staticEntries.has('https://cult.medolingo.me/_next/static/chunks/chunk-124.js')).toBe(true);
  });
});

describe('Wave 4 — Chrome Extension HUD v1.6.1 Parity', () => {
  it('unifies unknown-project compatibility under same_project vs any_eligible_project', () => {
    const math = loadHudMath();
    expect(math.areProjectsCompatible('', '', 'same_project')).toBe(true);
    expect(math.areProjectsCompatible('Study', ' study ', 'same_project')).toBe(true);
    expect(math.areProjectsCompatible('', 'Study', 'same_project')).toBe(false);
    expect(math.areProjectsCompatible('Study', '', 'same_project')).toBe(false);
    expect(math.areProjectsCompatible('Study', 'Code', 'same_project')).toBe(false);
    expect(math.areProjectsCompatible('', 'Study', 'any_eligible_project')).toBe(true);
  });

  it('normalizes overlapping intervals by project weight and prevents double counting', () => {
    const math = loadHudMath();
    const cfg = {
      toggl_projects: [
        { project_id: 1, name: 'Light Reading' },
        { project_id: 2, name: 'Deep Engineering' },
      ],
      project_weights: { '1': 1.0, '2': 2.0 },
    };
    const t0 = Date.UTC(2027, 0, 1, 10, 0, 0);
    const block = math.buildLatestStitchedBlockFromEntries(
      [
        { startMs: t0, endMs: t0 + 40 * 60_000, durationSeconds: 2400, projectName: 'Light Reading' },
        { startMs: t0 + 20 * 60_000, endMs: t0 + 50 * 60_000, durationSeconds: 1800, projectName: 'Deep Engineering' },
      ],
      7,
      'any_eligible_project',
      null,
      cfg
    );

    expect(block).not.toBeNull();
    expect(block!.totalSeconds).toBe(3000);
    expect(block!.segments).toEqual([
      { durationSeconds: 1200, projectName: 'Light Reading' },
      { durationSeconds: 1800, projectName: 'Deep Engineering' },
    ]);
  });

  it('matches src/domain/seclusion.ts Qi and Stone output on mixed-project stitched blocks', () => {
    const math = loadHudMath();
    const t0 = Date.UTC(2027, 0, 1, 8, 0, 0);
    const config = {
      ...DEFAULT_SETTINGS_CONFIG,
      toggl: {
        ...DEFAULT_SETTINGS_CONFIG.toggl,
        context_rule: 'any_eligible_project' as const,
        stone_project_weight_cap: 1.25,
        project_weights: { '1': 1.0, '2': 2.0 },
      },
    };
    const version: SettingsVersionRow = {
      id: 1,
      version_num: 1,
      effective_from: '-infinity',
      config_json: config,
      change_summary: 'test',
      created_at: new Date(t0).toISOString(),
    };

    const domainBlocks = stitchAndScoreSeclusion(
      [
        { entryId: 1, projectId: 1, description: 'Read', startAtMs: t0, stopAtMs: t0 + 30 * 60_000, weight: 1.0 },
        { entryId: 2, projectId: 2, description: 'Build', startAtMs: t0 + 32 * 60_000, stopAtMs: t0 + 62 * 60_000, weight: 2.0 },
      ],
      [version]
    );
    expect(domainBlocks).toHaveLength(1);
    const expected = domainBlocks[0]!;

    const hudCfg = {
      toggl_projects: [
        { project_id: 1, name: 'Read' },
        { project_id: 2, name: 'Build' },
      ],
      project_weights: { '1': 1.0, '2': 2.0 },
      qi_brackets: config.toggl.qi_brackets,
      stone_brackets: config.toggl.stone_brackets,
      stone_project_weight_cap: 1.25,
    };
    const hudProg = math.computeHudProgress({
      elapsedSeconds: 3600,
      liveSeconds: 1800,
      segments: [{ durationSeconds: 1800, projectName: 'Read' }],
      config: hudCfg,
      qiBrackets: hudCfg.qi_brackets,
      stoneBrackets: hudCfg.stone_brackets,
      projectWeight: 2.0,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 0,
      innerWorldQiBonusPct: 0,
      innerWorldStoneBonusPct: 0,
    });

    expect(hudProg.estimatedQi).toBe(Math.round(expected.baseQi));
    expect(hudProg.estimatedStones).toBe(expected.targetStones);
  });

  it('distinguishes Toggl timer pages from reports/settings pages for heartbeat expiry', () => {
    const math = loadHudMath();
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/timer')).toBe(true);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/1234567/timer')).toBe(true);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/')).toBe(true);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/reports/summary')).toBe(false);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/1234567/reports/summary')).toBe(false);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/1234567/projects')).toBe(false);
    expect(math.isTogglTimerPageUrl('https://track.toggl.com/settings')).toBe(false);
    expect(math.isTogglTimerPageUrl('https://example.com/timer')).toBe(false);
  });

  it('excludes 0x-weight projects from overlap resolution and stitched totals', () => {
    const math = loadHudMath();
    const cfg = {
      toggl_projects: [
        { project_id: 1, name: 'Admin' },
        { project_id: 2, name: 'Deep Engineering' },
      ],
      project_weights: { '1': 0, '2': 2.0 },
    };
    const t0 = Date.UTC(2027, 0, 1, 10, 0, 0);
    const block = math.buildLatestStitchedBlockFromEntries(
      [
        { startMs: t0, endMs: t0 + 20 * 60_000, durationSeconds: 1200, projectName: 'Admin' },
        { startMs: t0 + 22 * 60_000, endMs: t0 + 52 * 60_000, durationSeconds: 1800, projectName: 'Deep Engineering' },
      ],
      7,
      'any_eligible_project',
      null,
      cfg
    );
    expect(block).not.toBeNull();
    expect(block!.totalSeconds).toBe(1800);
    expect(block!.segments).toEqual([{ durationSeconds: 1800, projectName: 'Deep Engineering' }]);
  });

  it('preserves server-seeded carryover under same_project and conserves segments via shared helpers', () => {
    const math = loadHudMath();
    const nowMs = Date.UTC(2027, 0, 1, 12, 5, 0);
    const srvStopped = math.resolveEffectiveLastStopped(
      null,
      {
        latest_block_end_at: new Date(nowMs - 120_000).toISOString(),
        latest_block_active_seconds: 1800,
      },
      nowMs,
      7
    );
    expect(srvStopped).not.toBeNull();
    expect(srvStopped?.projectUnknown).toBe(true);
    expect(math.computeStitchedCarryover(srvStopped, 'Deep Work', nowMs, 7, 'same_project', nowMs)).toBe(1800);

    const carried = math.resolveCarryoverSegments(
      1800,
      [[{ durationSeconds: 1800, projectName: 'Read' }, { durationSeconds: 1200, projectName: 'Build' }]],
      'Fallback'
    );
    expect(carried).toEqual([{ durationSeconds: 1800, projectName: 'Read' }]);

    const stopped = math.buildStoppedSegments(carried, 1800, 3000, 'Build');
    expect(stopped).toEqual([
      { durationSeconds: 1800, projectName: 'Read' },
      { durationSeconds: 1200, projectName: 'Build' },
    ]);
  });
});

describe('Wave 4 — Login ReturnTo Redirect Safety', () => {
  it('blocks off-origin, protocol-relative, backslash, and /login redirects', () => {
    const origin = 'https://cult.medolingo.me';
    expect(sanitizeReturnTo('/?tab=shop', origin)).toBe('/?tab=shop');
    expect(sanitizeReturnTo('/\\attacker.example', origin)).toBe('/');
    expect(sanitizeReturnTo('/%5cattacker.example', origin)).toBe('/');
    expect(sanitizeReturnTo('//attacker.example/path', origin)).toBe('/');
    expect(sanitizeReturnTo('https://attacker.example/', origin)).toBe('/');
    expect(sanitizeReturnTo('/login?x=1', origin)).toBe('/');
    expect(sanitizeReturnTo(null, origin)).toBe('/');
  });
});
