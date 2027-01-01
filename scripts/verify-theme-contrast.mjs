#!/usr/bin/env node
/**
 * Automated WCAG 2.1 AA contrast verifier for all 12 Cultivation themes
 * (and the 3 temp-novel reader themes: dark, light, sepia).
 * Fails with exit code 1 if any checked pair falls below WCAG AA minimums.
 */

const CULTIVATION_THEMES = {
  'starlight-paper': {
    skyBg: '#070E1A', skySurface: '#101B2F', skyInk: '#EDF4FD', skyMuted: '#9CB3D1', skyAccent: '#4CB9CE', skyGold: '#E4BC63',
    spineBg: '#0A1322', spineSurface: '#122038', spineInk: '#EDF4FD', spineMuted: '#94ACC9',
    canvas: '#FAF9F6', surface: '#F2F1EC', surfaceLift: '#FFFFFF',
    ink: '#0F1621', inkSoft: '#3C4655', inkMuted: '#566273',
    jade: '#0E6E7D', jadeContrast: '#FFFFFF', gold: '#8A6215', goldContrast: '#FFFFFF', crimson: '#B42028', crimsonText: '#9E1B22',
  },
  'jade-horizon': {
    skyBg: '#0A1311', skySurface: '#111F1C', skyInk: '#EEF5F1', skyMuted: '#9DB5AA', skyAccent: '#36C191', skyGold: '#DFB55B',
    spineBg: '#0C1614', spineSurface: '#13231F', spineInk: '#EEF5F1', spineMuted: '#97AFA4',
    canvas: '#FAF9F6', surface: '#F2F0E9', surfaceLift: '#FFFFFF',
    ink: '#0E0E0E', inkSoft: '#3F423E', inkMuted: '#5A5D57',
    jade: '#0F766E', jadeContrast: '#FFFFFF', gold: '#8A6214', goldContrast: '#FFFFFF', crimson: '#B41E22', crimsonText: '#9E1B1F',
  },
  'crimson-ink': {
    skyBg: '#120B0C', skySurface: '#1E1315', skyInk: '#F7F1EE', skyMuted: '#C2A8A8', skyAccent: '#E0565B', skyGold: '#DFB468',
    spineBg: '#150D0F', spineSurface: '#221518', spineInk: '#F7F1EE', spineMuted: '#BEA4A4',
    canvas: '#FBF8F4', surface: '#F3EDE6', surfaceLift: '#FFFFFF',
    ink: '#120E0E', inkSoft: '#453A39', inkMuted: '#615351',
    jade: '#156B5B', jadeContrast: '#FFFFFF', gold: '#8A5E14', goldContrast: '#FFFFFF', crimson: '#B41E24', crimsonText: '#9E191F',
  },
  'amber-dusk': {
    skyBg: '#15100B', skySurface: '#221A12', skyInk: '#F7F2E9', skyMuted: '#C5B49C', skyAccent: '#E2AE52', skyGold: '#E8C06E',
    spineBg: '#17120C', spineSurface: '#251D14', spineInk: '#F7F2E9', spineMuted: '#C2B097',
    canvas: '#F7F2E8', surface: '#EEE6D8', surfaceLift: '#FDFBF7',
    ink: '#1C1610', inkSoft: '#4C3F31', inkMuted: '#675746',
    jade: '#1B6B56', jadeContrast: '#FFFFFF', gold: '#8A5B10', goldContrast: '#FFFFFF', crimson: '#A82C24', crimsonText: '#94231C',
  },
  'celadon-mist': {
    skyBg: '#0F1D19', skySurface: '#182C27', skyInk: '#EDF5F1', skyMuted: '#A1BDB3', skyAccent: '#52C49A', skyGold: '#DFB66A',
    spineBg: '#11211D', spineSurface: '#192E28', spineInk: '#ECF4F0', spineMuted: '#9EB9AF',
    canvas: '#EEF3EF', surface: '#E3EBE5', surfaceLift: '#F8FBF9',
    ink: '#12211C', inkSoft: '#364F46', inkMuted: '#4C675D',
    jade: '#16684F', jadeContrast: '#FFFFFF', gold: '#825718', goldContrast: '#FFFFFF', crimson: '#A83E2B', crimsonText: '#943524',
  },
  'obsidian-jade': {
    skyBg: '#070B0A', skySurface: '#0F1614', skyInk: '#EDF4F0', skyMuted: '#98AFA4', skyAccent: '#32BD8A', skyGold: '#DFB660',
    spineBg: '#080C0B', spineSurface: '#101816', spineInk: '#ECF3EF', spineMuted: '#93AAA0',
    canvas: '#0B100E', surface: '#121A17', surfaceLift: '#17221E',
    ink: '#EDF4F0', inkSoft: '#B4C7BE', inkMuted: '#8FA79C',
    jade: '#32BD8A', jadeContrast: '#06150F', gold: '#DFB660', goldContrast: '#0F1621', crimson: '#B8282E', crimsonText: '#F49396',
  },
  'midnight-astrum': {
    skyBg: '#050911', skySurface: '#0C1424', skyInk: '#ECF3FC', skyMuted: '#96AED0', skyAccent: '#47B7CE', skyGold: '#E2B85E',
    spineBg: '#060B15', spineSurface: '#0E1729', spineInk: '#ECF3FC', spineMuted: '#92AACA',
    canvas: '#090F1A', surface: '#101A2B', surfaceLift: '#152338',
    ink: '#ECF3FC', inkSoft: '#B5C8E0', inkMuted: '#8FA7C7',
    jade: '#47B7CE', jadeContrast: '#06131A', gold: '#E2B85E', goldContrast: '#0F1621', crimson: '#B82A32', crimsonText: '#F5969B',
  },
  'crimson-forge': {
    skyBg: '#0A0708', skySurface: '#161012', skyInk: '#F5EFEF', skyMuted: '#BCA3A6', skyAccent: '#DF4A50', skyGold: '#D9AA62',
    spineBg: '#0B0809', spineSurface: '#171012', spineInk: '#F4EEEE', spineMuted: '#B9A0A3',
    canvas: '#0E0A0B', surface: '#171113', surfaceLift: '#20171A',
    ink: '#F5EFEF', inkSoft: '#CBB8BA', inkMuted: '#A79094',
    jade: '#3CB589', jadeContrast: '#071510', gold: '#D9AA62', goldContrast: '#0F1621', crimson: '#BA262D', crimsonText: '#F79498',
  },
  'pine-monastery': {
    skyBg: '#08100C', skySurface: '#111F18', skyInk: '#EEF4EE', skyMuted: '#A0B8A8', skyAccent: '#52B886', skyGold: '#D8BF84',
    spineBg: '#09120E', spineSurface: '#12211A', spineInk: '#EDF3ED', spineMuted: '#9CB4A4',
    canvas: '#0D1612', surface: '#14221B', surfaceLift: '#1B2C24',
    ink: '#EEF4EE', inkSoft: '#B8CBBF', inkMuted: '#93AC9D',
    jade: '#52B886', jadeContrast: '#07150E', gold: '#D8BF84', goldContrast: '#0F1621', crimson: '#B0352D', crimsonText: '#F49E97',
  },
  'monochrome-scroll': {
    skyBg: '#F3F2EC', skySurface: '#E9E7DF', skyInk: '#111110', skyMuted: '#56564F', skyAccent: '#0F766E', skyGold: '#8A6214',
    spineBg: '#F4F2EC', spineSurface: '#E9E6DD', spineInk: '#111110', spineMuted: '#585750',
    canvas: '#FAF9F6', surface: '#F2F0E9', surfaceLift: '#FFFFFF',
    ink: '#111110', inkSoft: '#3F3F3A', inkMuted: '#5A5952',
    jade: '#0F766E', jadeContrast: '#FFFFFF', gold: '#8A6214', goldContrast: '#FFFFFF', crimson: '#B41E22', crimsonText: '#9E1B1F',
  },
  'warm-parchment': {
    skyBg: '#EDE4D3', skySurface: '#E2D5BE', skyInk: '#1F1811', skyMuted: '#5C4B3A', skyAccent: '#1C6B55', skyGold: '#825410',
    spineBg: '#EFE6D6', spineSurface: '#E4D8C2', spineInk: '#1F1811', spineMuted: '#5C4B3A',
    canvas: '#F5EFE4', surface: '#ECE2D1', surfaceLift: '#FCF8F1',
    ink: '#1F1811', inkSoft: '#4D3F30', inkMuted: '#635240',
    jade: '#1C6B55', jadeContrast: '#FFFFFF', gold: '#825410', goldContrast: '#FFFFFF', crimson: '#A63429', crimsonText: '#942B21',
  },
  'frost-lotus': {
    skyBg: '#E5EEF1', skySurface: '#D7E5EA', skyInk: '#0F1D24', skyMuted: '#425B68', skyAccent: '#0E7490', skyGold: '#885316',
    spineBg: '#EAF1F4', spineSurface: '#DCE8ED', spineInk: '#0F1D24', spineMuted: '#425B68',
    canvas: '#F4F8F9', surface: '#E9F0F3', surfaceLift: '#FFFFFF',
    ink: '#0F1D24', inkSoft: '#334C59', inkMuted: '#47616F',
    jade: '#0E7490', jadeContrast: '#FFFFFF', gold: '#885316', goldContrast: '#FFFFFF', crimson: '#B42934', crimsonText: '#9E212B',
  },
};

const NOVEL_THEMES = {
  dark: { bg: '#0E1217', surface: '#161C24', ink: '#EEF3F8', muted: '#99A8BA', accent: '#3EC49A', danger: '#F28B8F' },
  light: { bg: '#FAF9F6', surface: '#F1EFE8', ink: '#141920', muted: '#576270', accent: '#0F766E', danger: '#A61F25' },
  sepia: { bg: '#F4ECE0', surface: '#E9DEC9', ink: '#241B12', muted: '#604F3C', accent: '#1B6B55', danger: '#9E281F' },
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const failures = [];
let checked = 0;

function check(scope, label, fg, bg, min) {
  checked += 1;
  const ratio = contrastRatio(fg, bg);
  if (ratio < min) {
    failures.push(`${scope} :: ${label} (${fg} on ${bg}) = ${ratio.toFixed(2)}:1 < ${min}:1`);
  }
}

for (const [id, t] of Object.entries(CULTIVATION_THEMES)) {
  check(`cult/${id}`, 'skyInk/skyBg', t.skyInk, t.skyBg, 4.5);
  check(`cult/${id}`, 'skyMuted/skyBg', t.skyMuted, t.skyBg, 4.5);
  check(`cult/${id}`, 'skyMuted/skySurface', t.skyMuted, t.skySurface, 4.5);
  check(`cult/${id}`, 'skyAccent/skyBg', t.skyAccent, t.skyBg, 3.0);
  check(`cult/${id}`, 'skyGold/skyBg', t.skyGold, t.skyBg, 3.0);
  check(`cult/${id}`, 'spineInk/spineBg', t.spineInk, t.spineBg, 4.5);
  check(`cult/${id}`, 'spineMuted/spineSurface', t.spineMuted, t.spineSurface, 4.5);
  check(`cult/${id}`, 'ink/canvas', t.ink, t.canvas, 4.5);
  check(`cult/${id}`, 'inkSoft/canvas', t.inkSoft, t.canvas, 4.5);
  check(`cult/${id}`, 'inkMuted/canvas', t.inkMuted, t.canvas, 4.5);
  check(`cult/${id}`, 'inkMuted/surface', t.inkMuted, t.surface, 4.5);
  check(`cult/${id}`, 'jade/canvas', t.jade, t.canvas, 4.5);
  check(`cult/${id}`, 'jadeContrast/jade', t.jadeContrast, t.jade, 4.5);
  check(`cult/${id}`, 'gold/canvas', t.gold, t.canvas, 4.5);
  check(`cult/${id}`, 'goldContrast/gold', t.goldContrast, t.gold, 4.5);
  check(`cult/${id}`, 'crimsonText/canvas', t.crimsonText, t.canvas, 4.5);
  check(`cult/${id}`, '#FFFFFF/crimson', '#FFFFFF', t.crimson, 4.5);
}

for (const [id, t] of Object.entries(NOVEL_THEMES)) {
  check(`novel/${id}`, 'ink/bg', t.ink, t.bg, 4.5);
  check(`novel/${id}`, 'ink/surface', t.ink, t.surface, 4.5);
  check(`novel/${id}`, 'muted/bg', t.muted, t.bg, 4.5);
  check(`novel/${id}`, 'muted/surface', t.muted, t.surface, 4.5);
  check(`novel/${id}`, 'accent/bg', t.accent, t.bg, 4.5);
  check(`novel/${id}`, 'danger/bg', t.danger, t.bg, 4.5);
}

if (failures.length > 0) {
  console.error(`WCAG AA contrast check FAILED (${failures.length}/${checked} pairs):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}

console.log(`WCAG AA contrast check PASSED: ${checked}/${checked} token pairs across 12 Cultivation + 3 Novel themes.`);
