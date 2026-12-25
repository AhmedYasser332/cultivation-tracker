import { describe, expect, it } from 'vitest';
import { classifySettingsDiff, isStoneBracketsLoosening } from '@/domain/cooling-off';
import { cloneDefaultSettings } from '@/domain/defaults';

describe('Full-Economy 24h Cooling-Off Classifier (FR-12 / Stage 3 Option A)', () => {
  it('applies everything immediately before gate_initialized is finalized', () => {
    const oldCfg = cloneDefaultSettings();
    const nextCfg = cloneDefaultSettings();
    nextCfg.novel_gate.grandfathered_until_chapter = 400;
    nextCfg.novel_gate.single_chapter_cost = 5;

    const res = classifySettingsDiff(oldCfg, nextCfg, false);
    expect(res.queuedCoolingOff).toHaveLength(0);
    expect(res.immediateConfig.novel_gate.grandfathered_until_chapter).toBe(400);
    expect(res.immediateConfig.novel_gate.single_chapter_cost).toBe(5);
  });

  it('queues raising quarantine_threshold_minutes (loosening) and applies lowering immediately (tightening)', () => {
    const oldCfg = cloneDefaultSettings();
    const looser = cloneDefaultSettings();
    looser.toggl.quarantine_threshold_minutes = 480;

    const resLoose = classifySettingsDiff(oldCfg, looser, true);
    expect(resLoose.queuedCoolingOff.map((q) => q.setting_key)).toContain('toggl.quarantine_threshold_minutes');
    expect(resLoose.immediateConfig.toggl.quarantine_threshold_minutes).toBe(360);

    const tighter = cloneDefaultSettings();
    tighter.toggl.quarantine_threshold_minutes = 240;
    const resTight = classifySettingsDiff(oldCfg, tighter, true);
    expect(resTight.queuedCoolingOff).toHaveLength(0);
    expect(resTight.cancelledPendingKeys).toContain('toggl.quarantine_threshold_minutes');
    expect(resTight.immediateConfig.toggl.quarantine_threshold_minutes).toBe(240);
  });

  it('catches omitting a previously excluded 0.0 Toggl project weight via union(keys)', () => {
    const oldCfg = cloneDefaultSettings();
    oldCfg.toggl.project_weights['999'] = 0.0;

    const nextCfg = cloneDefaultSettings(); // '999' omitted -> effective default 1.0 (> 0.0!)

    const res = classifySettingsDiff(oldCfg, nextCfg, true);
    expect(res.queuedCoolingOff.map((q) => q.setting_key)).toContain('toggl.project_weights.999');
    expect(res.immediateConfig.toggl.project_weights['999']).toBe(0.0);
  });

  it('keeps qi_brackets strictly immediate while queuing any stone_brackets yield or terminal slope increase', () => {
    const oldCfg = cloneDefaultSettings();
    const nextCfg = cloneDefaultSettings();
    const lastIdx = nextCfg.toggl.stone_brackets.length - 1;
    nextCfg.toggl.qi_brackets[0]!.mult = 1.5; // Qi-only -> immediate!
    nextCfg.toggl.stone_brackets[lastIdx]!.mult = 0.9; // Raises [240, ∞) terminal slope -> 24h queue!

    const res = classifySettingsDiff(oldCfg, nextCfg, true);
    expect(res.immediateConfig.toggl.qi_brackets[0]!.mult).toBe(1.5);
    expect(res.immediateConfig.toggl.stone_brackets[lastIdx]!.mult).toBe(0.8);
    expect(res.queuedCoolingOff.map((q) => q.setting_key)).toContain('toggl.stone_brackets');

    // Non-increasing stone bracket edit applies immediately
    const tighterStones = cloneDefaultSettings().toggl.stone_brackets;
    tighterStones[0]!.mult = 0.4;
    expect(isStoneBracketsLoosening(oldCfg.toggl.stone_brackets, tighterStones)).toBe(false);
  });

  it('guards sect.daily_stones_reward and sect.weekly_stones_reward under 24h Cooling-Off', () => {
    const oldCfg = cloneDefaultSettings();
    const looser = cloneDefaultSettings();
    looser.sect.daily_stones_reward = 5;
    looser.sect.weekly_stones_reward = 25;

    const resLoose = classifySettingsDiff(oldCfg, looser, true);
    expect(resLoose.queuedCoolingOff.map((q) => q.setting_key)).toEqual(
      expect.arrayContaining(['sect.daily_stones_reward', 'sect.weekly_stones_reward'])
    );
    expect(resLoose.immediateConfig.sect.daily_stones_reward).toBe(0);
    expect(resLoose.immediateConfig.sect.weekly_stones_reward).toBe(10);

    const tighter = cloneDefaultSettings();
    tighter.sect.weekly_stones_reward = 5;
    const resTight = classifySettingsDiff(oldCfg, tighter, true);
    expect(resTight.queuedCoolingOff).toHaveLength(0);
    expect(resTight.immediateConfig.sect.weekly_stones_reward).toBe(5);
    expect(resTight.cancelledPendingKeys).toContain('sect.weekly_stones_reward');
  });

  it('isolates Mohasba action_rules mode_and_stones leaf from immediate base_qi and dao_heart_enabled edits', () => {
    const oldCfg = cloneDefaultSettings();
    const nextCfg = cloneDefaultSettings();
    nextCfg.mohasba.action_rules['act-1'] = {
      mode: 'QI_AND_STONES',
      base_qi: 50,
      base_stones: 10,
      dao_heart_enabled: true,
    };

    const res = classifySettingsDiff(oldCfg, nextCfg, true);
    expect(res.queuedCoolingOff).toContainEqual(
      expect.objectContaining({
        setting_key: 'mohasba.action_rules.act-1.mode_and_stones',
        proposed_value: { mode: 'QI_AND_STONES', base_stones: 10 },
      })
    );
    // Immediate config keeps base_qi=50 & dao_heart_enabled=true while holding mode='OFF', base_stones=0
    expect(res.immediateConfig.mohasba.action_rules['act-1']).toEqual({
      mode: 'OFF',
      base_stones: 0,
      base_qi: 50,
      dao_heart_enabled: true,
    });
  });

  it('handles mixed saves (immediate tightening + 24h loosening + timezone queue)', () => {
    const oldCfg = cloneDefaultSettings();
    const nextCfg = cloneDefaultSettings();
    nextCfg.account.iana_timezone = 'UTC';
    nextCfg.novel_gate.single_chapter_cost = 22; // tightening -> immediate + auto-cancel
    nextCfg.manual.daily_stone_cap = 36; // loosening -> queued

    const res = classifySettingsDiff(oldCfg, nextCfg, true);
    expect(res.immediateConfig.novel_gate.single_chapter_cost).toBe(22);
    expect(res.immediateConfig.manual.daily_stone_cap).toBe(24);
    expect(res.immediateConfig.account.iana_timezone).toBe('Africa/Cairo');
    expect(res.cancelledPendingKeys).toContain('novel_gate.single_chapter_cost');
    expect(res.queuedCoolingOff.map((q) => q.setting_key)).toEqual(
      expect.arrayContaining(['account.iana_timezone', 'manual.daily_stone_cap'])
    );
  });
});
