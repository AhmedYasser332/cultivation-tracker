import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { classifySettingsDiff } from '@/domain/cooling-off';
import {
  cloneDefaultSettings,
  DEFAULT_PAVILION_CONFIG,
  DEFAULT_SECT_CONFIG,
  DEFAULT_TRIBULATION_CONFIG,
} from '@/domain/defaults';
import { computeLiveSeclusionProgress } from '@/domain/gamification';
import { PAVILION_CATALOG } from '@/domain/pavilion';
import { SECT_RANKS } from '@/domain/sect';
import { SettingsConfigSchema } from '@/domain/validation';

const require = createRequire(import.meta.url);
const extMath = require('../../extensions/toggl-seclusion-hud/shared/seclusion-math.js') as {
  normalizeProjectName: (raw: string) => string;
  resolveProjectWeightByName: (name: string, cfg: Record<string, unknown>) => number;
  computeHudProgress: (params: Record<string, unknown>) => {
    estimatedQi: number;
    estimatedStones: number;
  };
  computeStitchedCarryover: (
    lastStopped: { stoppedAtMs: number; totalSeconds: number; projectName: string; rawStartMs?: number } | null,
    newProjectName: string,
    nowMs: number,
    graceMinutes: number,
    contextRule: string,
    incomingRawStartMs?: number
  ) => number;
};

describe('Wave 2 Economy Calibration, Cooling-Off, and Extension Parity', () => {
  it('enforces calibrated Wave 2 defaults across Pavilion, Tribulation, and Sect', () => {
    const elixir = PAVILION_CATALOG.find((i) => i.id === 'meridian_elixir')!;
    const leave = PAVILION_CATALOG.find((i) => i.id === 'seclusion_leave_talisman')!;
    expect(elixir.defaultCostStones).toBe(75);
    expect(leave.defaultCostStones).toBe(35);
    expect(DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap).toBe(250);
    expect(DEFAULT_TRIBULATION_CONFIG.max_stone_penalty).toBe(50);
    expect(DEFAULT_TRIBULATION_CONFIG.max_qi_penalty).toBe(300);
    expect(DEFAULT_TRIBULATION_CONFIG.max_dao_heart_debuff).toBe(15);
    expect(DEFAULT_SECT_CONFIG.heavy_project_min_weight).toBe(2.0);
    expect(SECT_RANKS[SECT_RANKS.length - 1]!.min_contribution).toBe(10_000);
  });

  it('defaults missing Wave 2 fields cleanly when parsing legacy Wave 1 settings JSON', () => {
    const legacy = cloneDefaultSettings() as unknown as Record<string, unknown>;
    delete legacy.inner_world;
    delete (legacy.pavilion as Record<string, unknown>).meridian_elixir_qi_cap;
    delete (legacy.sect as Record<string, unknown>).heavy_project_min_weight;

    const parsed = SettingsConfigSchema.parse(legacy);
    expect(parsed.pavilion.meridian_elixir_qi_cap).toBe(250);
    expect(parsed.sect.heavy_project_min_weight).toBe(2.0);
    expect(parsed.inner_world.foundation_gates_enabled).toBe(true);
    expect(parsed.inner_world.refine_cost_per_delta_fledgling).toBe(150);
  });

  it('matches capped Meridian Elixir (+250 Qi) & Inner World passives identically between domain and extension', () => {
    const cfg = cloneDefaultSettings();
    // 4h on 2.4x project => huge normalQi, so +25% elixir MUST cap strictly at +250 Qi!
    const noElixir = computeLiveSeclusionProgress({
      elapsedSeconds: 14_400,
      qiBrackets: cfg.toggl.qi_brackets,
      stoneBrackets: cfg.toggl.stone_brackets,
      projectWeight: 2.4,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 12,
      qiMultiplier: 1.0,
      elixirQiCap: 250,
      innerWorldQiBonusPct: 4.5,
      innerWorldStoneBonusPct: 2.5,
    });
    const withElixir = computeLiveSeclusionProgress({
      elapsedSeconds: 14_400,
      qiBrackets: cfg.toggl.qi_brackets,
      stoneBrackets: cfg.toggl.stone_brackets,
      projectWeight: 2.4,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 12,
      qiMultiplier: 1.25,
      elixirQiCap: 250,
      innerWorldQiBonusPct: 4.5,
      innerWorldStoneBonusPct: 2.5,
    });
    expect(withElixir.estimatedQi - noElixir.estimatedQi).toBe(250);

    const ext = extMath.computeHudProgress({
      elapsedSeconds: 14_400,
      qiBrackets: cfg.toggl.qi_brackets,
      stoneBrackets: cfg.toggl.stone_brackets,
      projectWeight: 2.4,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 12,
      qiMultiplier: 1.25,
      elixirQiCap: 250,
      innerWorldQiBonusPct: 4.5,
      innerWorldStoneBonusPct: 2.5,
    });
    expect(ext.estimatedQi).toBe(withElixir.estimatedQi);
    expect(ext.estimatedStones).toBe(withElixir.estimatedStones);
  });

  it('guards all Wave 2 economic knobs under 24h Cooling-Off', () => {
    const oldCfg = cloneDefaultSettings();
    const looser = cloneDefaultSettings();
    looser.pavilion.meridian_elixir_qi_cap = 500;
    looser.tribulation.rest_days = [5, 6]; // added Saturday (6)
    looser.inner_world.foundation_gates_enabled = false;
    looser.inner_world.refine_cost_per_delta_fledgling = 100;
    looser.sect.heavy_project_min_weight = 1.2;

    const res = classifySettingsDiff(oldCfg, looser, true);
    const keys = res.queuedCoolingOff.map((q) => q.setting_key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'pavilion.meridian_elixir_qi_cap',
        'tribulation.rest_days',
        'inner_world.foundation_gates_enabled',
        'inner_world.refine_cost_per_delta_fledgling',
        'sect.heavy_project_min_weight',
      ])
    );
    expect(res.immediateConfig.pavilion.meridian_elixir_qi_cap).toBe(250);
    expect(res.immediateConfig.tribulation.rest_days).toEqual([5]);
    expect(res.immediateConfig.inner_world.foundation_gates_enabled).toBe(true);
  });

  it('normalizes Toggl bulleted project pills and prevents same-timer reload double-stitching', () => {
    const hudCfg = {
      toggl_projects: [{ project_id: 42, name: 'College Studying', color: '#444' }],
      project_weights: { '42': 2.4 },
    };
    expect(extMath.normalizeProjectName('• College Studying')).toBe('college studying');
    expect(extMath.resolveProjectWeightByName('• College Studying', hudCfg)).toBe(2.4);

    // Same-timer reload (rawStartMs within 5s) must return 0 carryover (fixes 1:21:07 -> 1:23:45 bug)
    const stopped = {
      stoppedAtMs: 5_000_000,
      rawStartMs: 133_000,
      totalSeconds: 4867,
      projectName: 'College Studying',
    };
    expect(
      extMath.computeStitchedCarryover(stopped, '• College Studying', 5_003_000, 7, 'same_project', 134_500)
    ).toBe(0);

    // Micro-blip (< 10s) must never pollute carryover
    const micro = { stoppedAtMs: 5_000_000, rawStartMs: 4_995_000, totalSeconds: 5, projectName: 'College Studying' };
    expect(
      extMath.computeStitchedCarryover(micro, 'College Studying', 5_010_000, 7, 'same_project', 5_010_000)
    ).toBe(0);

    // Genuine post-stop session after 2m break stitches cleanly
    expect(
      extMath.computeStitchedCarryover(stopped, '• College Studying', 5_120_000, 7, 'same_project', 5_120_000)
    ).toBe(4867);
  });
});
