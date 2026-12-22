'use client';

import { useEffect, useId, useRef } from 'react';
import { FLEDGLING_SPECTRUM, IMMORTAL_POTENTIALS, PIVOTAL_RANKS } from '@/domain/inner-world';
import type { InnerWorldLandmarksMap } from '@/domain/types';

export interface InnerWorld3DStageProps {
  rank: number;
  realmNameAr: string;
  realmTier: string;
  daoHeartScore: number;
  tribulationActive: boolean;
  weatherLabelAr: string;
  weatherTone: 'jade' | 'gold' | 'danger';
  fledglingColorLevel: number | null;
  immortalPotentialTier: number | null;
  landmarks: InnerWorldLandmarksMap;
  awakenedCellsRatioPct: number;
  scope: 'total' | 'primary' | 'cells';
  onScopeChange: (scope: 'total' | 'primary' | 'cells') => void;
  upgradePulseKey: number;
}

type Stage = InnerWorld3DStageProps;
type Context = CanvasRenderingContext2D;
const scopes = [
  ['total', 'الإجمالي (الأصلي + 50T)'],
  ['primary', 'العالم الأصلي (التشي)'],
  ['cells', 'الـ 50 تريليون خلية (الجسد)'],
] as const;

const notes = [
  'تومض أول نبضة تشي في الدانتيان', 'تلتف خيوط التشي حول النواة', 'تتسع هالة النبض',
  'يستقر الجوهر في مدار دوّار', 'يتجمع الغبار حول بذرة الحياة', 'تتموّج طاقة البحر الملكي',
  'تدور أول قارة يشمية تحت السحب', 'تزداد السحب كثافة فوق القارة', 'تدور الكواكب حول شمس الدانتيان',
  'تتشابك مدارات المنظومات النجمية', 'تتفتح أذرع المجرة الحلزونية', 'تزدحم الأذرع بالغبار النجمي',
  'تضيء شبكة الخمسين تريليون خلية', 'تحمل كل خلية مستيقظة بذرة عالم', 'تستضيف الخلايا منظومات نجمية',
  'تمتد المنظومات بين عروق التشي', 'تدور مجرة في كل خلية مستيقظة', 'تترابط المجرات في عناقيد',
  'تدور تسعة أكوان حول كون مركزي', 'تتداخل مدارات الأكوان المتعددة', 'تتسع طبقات الأكوان الفائقة',
  'تكتمل يقظة الخمسين تريليون خلية', 'ينساب طيف الناشئ خلف الكتفين', 'تتمدد الهالة بين خيوط الطيف',
  'يشتد بريق الجوهر الحقيقي', 'تتسع هالة الروح الذهبية', 'تستقر المدارات فوق زهرة اللوتس',
  'تعلو قبة السماء فوق المدارات', 'تتوهج حواف الختم الإمبراطوري', 'تزداد كثافة تيارات التشي',
  'تنتظم المدارات حول محور السيادة', 'يتلألأ الدانتيان على عتبة الخلود', 'يظهر تاج الإمكانية فوق نواة ذهبية',
  'يتسع قوس النجوم السماوية', 'يتوهج الختم الملكي حول النواة', 'تحيط طبقة جديدة بعرش القوانين',
  'يشتد نور النواة الإمبراطورية', 'تمتد أشعة النواة عبر الهالة', 'تتحد المدارات في هالة ذهبية كاملة',
];

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const gold = '#ffda87';
const ice = '#95efff';
const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
const seed = (n: number) => (sin(n * 73.71 + 4) * 43758.54 % 1 + 1) % 1;

function tint(rank: number, storm: boolean) {
  const hue = storm ? 343 + rank / 3 : rank >= 33 ? 27 + (rank - 33) * 4 : 155 + rank * 4;
  return `hsl(${hue} 90% 69%)`;
}

function dot(c: Context, x: number, y: number, r: number, color: string | CanvasGradient, alpha = 1) {
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function glow(c: Context, x: number, y: number, r: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  dot(c, x, y, r, g, alpha);
}

function stroke(c: Context, color: string, width: number, alpha: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.globalAlpha = alpha;
  c.stroke();
}

function ring(c: Context, x: number, y: number, rx: number, ry: number, color: string, alpha: number) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, tau);
  stroke(c, color, 1, alpha);
}

// World units match the SVG. Positive camera z is between the robe and the viewer.
function camera(back: Context, front: Context, yaw: number, pitch: number) {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  return (x: number, y: number, z: number) => {
    const depth = z * cy - x * sy;
    const vz = depth * cp + y * sp;
    const scale = 860 / (860 - vz);
    return {
      x: (x * cy + z * sy) * scale, y: (y * cp - depth * sp) * scale,
      z: vz, scale, alpha: clamp(.72 + vz / 510, .24, 1), c: vz > 0 ? front : back,
    };
  };
}
type Project = ReturnType<typeof camera>;
type Point = ReturnType<Project>;

function planet(p: Point, radius: number, color: string, intensity: number) {
  const { c, x, y, scale } = p;
  const r = radius * scale, a = intensity * p.alpha;
  glow(c, x, y, r * 3.6, color, a * .64);
  const sphere = c.createRadialGradient(x - r * .36, y - r * .45, 0, x, y, r);
  ['white', color, '#102038', color].forEach((v, i) => sphere.addColorStop([0, .38, .92, 1][i]!, v));
  dot(c, x, y, r, sphere, a);
}

function cosmos(project: Project, s: Stage, t: number, color: string) {
  const { rank, scope, landmarks } = s;
  const observatory = landmarks.astral_law_observatory;
  const count = 1 + Math.floor(rank / 7) + Math.floor(observatory / 3);
  const light = scope === 'cells' ? .45 : 1;
  const bodies: (Point & { radius: number; color: string })[] = [];
  for (let i = 0; i < count; i++) {
    const radius = 143 + i * 13 + rank % 7 * 2;
    const angle = (i % 2 ? -1 : 1) * (.09 + (rank % 7) * .044 + .11 * i);
    const orbit = (a: number) => project(radius * cos(a) * cos(angle),
      8 + radius * cos(a) * sin(angle) + 22 * sin(a + i), radius * sin(a));
    let prev = orbit(0);
    for (let j = 1; j <= 96; j++) {
      const p = orbit(tau * j / 96);
      if (j === 1) {
        prev.c.beginPath();
        prev.c.moveTo(prev.x, prev.y);
      }
      prev.c.lineTo(p.x, p.y);
      if (j === 96 || prev.c !== p.c) {
        stroke(prev.c, i % 2 ? gold : color, prev.z > 0 ? 1 : .7, (.28 + observatory * .04) * light);
        p.c.beginPath();
        p.c.moveTo(p.x, p.y);
      }
      prev = p;
    }
    if (rank >= 7) bodies.push({ ...orbit(t * (.24 + i * .033) + i * 2.4), radius: 7, color: i % 2 ? gold : color });
    for (let j = 0; j < 4 + observatory; j++) {
      const p = orbit(t * .14 + tau * j / (4 + observatory));
      dot(p.c, p.x, p.y, p.scale * 1.25, gold, p.alpha * light);
    }
  }
  if (rank >= 11) {
    for (let i = 0; i < 90 + rank * 7; i++) {
      const r = 54 + seed(i) * 172;
      const a = r / 34 + t * .13 + (i % 3) * tau / 3 + seed(i + 33) * .35;
      const p = project(r * cos(a), (seed(i + 2) - .5) * 20 - 36 * cos(a), r * sin(a));
      dot(p.c, p.x, p.y, p.scale * (.38 + seed(i + 5)), i % 4 ? ice : gold, p.alpha * .65 * light);
    }
  }
  if (rank >= 19) {
    for (let i = 0; i < 9; i++) {
      const a = tau * i / 9 + t * .19;
      bodies.push({ ...project(181 * cos(a), 35 + 46 * sin(a * 2), 181 * sin(a)), radius: 4.5, color: gold });
    }
  }
  bodies.sort((a, b) => a.z - b.z).forEach(p => {
    planet(p, p.radius, p.color, light);
  });
  const cells = rank >= 13 ? 8 + Math.round(s.awakenedCellsRatioPct * .2) : 0;
  for (let i = 0; i < cells; i++) {
    const a = t * .4 + i * 2.4;
    const p = project(128 * cos(a), 72 * sin(i * 17 + t * .3), 128 * sin(a));
    planet(p, scope === 'cells' ? 3.7 : 2, ice, scope === 'primary' ? .25 : .9);
  }
  for (let i = 0; i < 35 + rank + landmarks.spirit_vein_nexus * 14; i++) {
    const u = (seed(i) + t * .095) % 1;
    const a = i * 2.4 + u * 4;
    const r = 92 + 32 * cos(u * tau);
    const p = project(r * cos(a), 172 - u * 325, r * sin(a));
    const q = project(r * cos(a - .07), 178 - u * 325, r * sin(a - .07));
    p.c.beginPath();
    p.c.moveTo(q.x, q.y);
    p.c.lineTo(p.x, p.y);
    stroke(p.c, i % 3 ? color : gold, p.scale, p.alpha * sin(u * PI) * .62);
  }
}

function ribbons(c: Context, level: number, t: number, lift: number) {
  FLEDGLING_SPECTRUM.slice(0, level).forEach(({ hex }, i) => {
    const side = i % 2 ? 1 : -1;
    const lane = Math.floor(i / 2);
    const wave = sin(t * 1.35 + i * 1.7);
    const x = 132 + lane * 30 + wave * 12;
    const y = -161 + lane * 69 + cos(t + i) * 18;
    c.save();
    c.scale(side, 1);
    c.translate(0, -lift);
    const silk = c.createLinearGradient(50, 50, x, y);
    silk.addColorStop(0, 'transparent');
    silk.addColorStop(.46, hex);
    silk.addColorStop(.83, hex + '99');
    silk.addColorStop(1, 'transparent');
    const bend = 155 + wave * 29;
    c.beginPath();
    c.moveTo(16, 64);
    c.bezierCurveTo(bend, 64, 78 + 35 * lane, y + 58, x, y);
    c.bezierCurveTo(103 + lane * 40, y + 95, bend + 42, 103, 16, 64);
    c.fillStyle = silk;
    c.globalAlpha = .78;
    c.shadowColor = hex;
    c.shadowBlur = 13;
    c.fill();
    stroke(c, hex, 1.6, .94);
    c.shadowBlur = 0;
    c.beginPath();
    c.moveTo(24, 65);
    c.bezierCurveTo(bend + 21, 80, 91 + lane * 38, y + 73, x, y);
    stroke(c, '#fffaee', 1, .56);
    c.restore();
  });
}

function crown(c: Context, project: Project, tier: number, rank: number, lift: number) {
  const stars = IMMORTAL_POTENTIALS.map(({ tier }) => {
    const u = (tier - 5) / 4;
    return project(u * (86 + rank - 33), -201 + 43 * u * u - lift, 26 - u * u * 71);
  });
  c.beginPath();
  stars.forEach(p => c.lineTo(p.x, p.y));
  stroke(c, gold, 1, .53);
  stars.forEach(({ x, y, scale }, i) => {
    const lit = i < tier;
    const r = (i === 4 ? 10 : 7) * scale;
    if (lit) glow(c, x, y, r * 2.7, gold, .95);
    c.beginPath();
    for (let j = 0; j < 8; j++) {
      const d = j % 2 ? r * .34 : r;
      c.lineTo(x + cos(j * PI / 4) * d, y + sin(j * PI / 4) * d * 1.32);
    }
    c.globalAlpha = 1;
    c.fillStyle = lit ? '#fffce2' : '#11243a';
    c.fill();
    stroke(c, lit ? gold : '#869ab8', 1.2, 1);
  });
}

function lawDome(c: Context, project: Project, rank: number, level: number, t: number, color: string) {
  const r = 174 + level * 4 + (rank >= 28 ? 10 : 0);
  // Stagger adjacent latitude bands to triangulate the far hemisphere.
  const vertex = (row: number, column: number) => {
    const latitude = (row / 8 - .5) * PI;
    const a = (column + (row % 2) * .5) * tau / 18 + t * .042;
    return project(r * cos(latitude) * cos(a), r * sin(latitude), r * cos(latitude) * sin(a));
  };
  c.beginPath();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 18; col++) {
      const p = vertex(row, col);
      if (p.z > 0) continue;
      const q = vertex(row, col + 1);
      const tip = vertex(row + 1, col + row % 2);
      c.moveTo(p.x, p.y);
      c.lineTo(q.x, q.y);
      c.lineTo(tip.x, tip.y);
      c.closePath();
    }
  }
  stroke(c, color, .8, .13 + level * .054);
  ring(c, 0, 0, r, r, ice, .16 + level * .09);
  if (rank >= 36) ring(c, 0, 0, r + 7, r + 7, gold, .52);
  if (rank === 39) {
    glow(c, 0, 0, 231, gold, .19);
    c.save();
    c.setLineDash([1.5, 6]);
    c.lineDashOffset = t * 8;
    ring(c, 0, 0, 218, 218, gold, .95);
    c.restore();
  }
}

function sky(c: Context, s: Stage, t: number, width: number, height: number, color: string) {
  const storm = s.tribulationActive, calm = !storm && s.daoHeartScore >= 80;
  glow(c, 0, -22, 176 + s.rank * 3, color, storm ? .37 : .28);
  glow(c, -135, -71, 203, storm ? '#6935ec' : '#266edd', .25);
  if (calm) {
    for (let i = 0; i < 17; i++) {
      const y = sin(t * .46 + i * .09) * 46 + i * 3;
      c.beginPath();
      c.moveTo(-width / 2, y - 125);
      c.bezierCurveTo(-180, y + 113, 0, -242 + y, width / 2, -105 - y);
      stroke(c, i < 10 ? '#52fabe' : gold, 8, .026);
    }
  }
  for (let i = 0; i < 130 + s.rank * 5 + (calm ? 90 : 0); i++) {
    const x = (seed(i) - .5) * width;
    const y = (.5 - (seed(3 * i + 6) + t * (calm ? .026 : .006)) % 1) * height;
    const a = .52 + .35 * sin(i + t * 1.4);
    const ink = i % 4 ? (calm ? '#72ffd1' : ice) : gold;
    if (i % 17 === 0) glow(c, x, y, 7, ink, a * .6);
    dot(c, x, y, .38 + seed(i + 43) ** 4 * 1.32, ink, a);
  }
  if (!storm) return;
  const phase = t % 4.8, side = Math.floor(t / 4.8) % 2 ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const u = (t * .48 + i / 3) % 1;
    ring(c, 0, 0, 139 + 78 * u, 168 + 54 * u, '#f18aff', .69 * (1 - u));
  }
  if (phase > .62) return;
  c.beginPath();
  c.moveTo(side * 217, -height / 2);
  for (let i = 1; i <= 14; i++) {
    const x = side * (218 - i * 9 + 45 * (seed(i + Math.floor(t / 4.8)) - .5));
    const y = -231 + i * 15;
    c.lineTo(x, y);
    if (i % 4 === 0) {
      c.lineTo(x + side * 29, y + 11);
      c.lineTo(x + side * 43, y + 46);
      c.moveTo(x, y);
    }
  }
  stroke(c, '#b561ff', 8, .32 * (1 - phase));
  stroke(c, '#fff3ff', 1.65, 1 - phase / .62);
}

function burst(c: Context, u: number, pivotal: boolean, lift: number) {
  const r = 36 + (1 - (1 - u) ** 3) * (pivotal ? 310 : 216);
  c.save();
  c.translate(0, 34 - lift);
  glow(c, 0, 0, r, gold, (1 - u) ** 3);
  c.shadowColor = gold;
  c.shadowBlur = 14;
  for (let i = 0; i < 3; i++) ring(c, 0, 0, r - i * 6, r - i * 6, gold, (1 - u) / (i + 1));
  c.beginPath();
  for (let i = 0; i < (pivotal ? 94 : 56); i++) {
    const d = r * (.42 + seed(i) * .67);
    const a = i * 2.4;
    c.moveTo(d * cos(a), d * sin(a));
    c.lineTo((d + 16) * cos(a), (d + 16) * sin(a));
  }
  stroke(c, '#fff2b5', 1.8, 1 - u);
  c.restore();
}


// Static geometry stays in SVG. Only the transforms and shimmer clock change per frame.
function portal(rank: number, color: string, id: string) {
  const immortal = rank >= 33;
  return (
    <g transform="translate(0 34)">
      <circle r="45" fill="#020b1b" stroke={`url(#${id}metal)`} strokeWidth="4" />
      <circle r="49" fill="none" stroke={gold} strokeDasharray={`1 ${9 - rank * .16}`} strokeWidth="3" />
      {rank >= 20 && <g data-spin="-12" fill="none" stroke={gold}>
        <circle r="53" strokeDasharray="16 4 2 4" />
        {rank >= 22 && <circle r="56" strokeDasharray="3 8" strokeWidth="1.7" />}
      </g>}
      <circle r="41" fill="#061027" />
      <g clipPath={`url(#${id}glass)`}>
        {Array.from({ length: 24 + rank }, (_, i) =>
          <circle key={i} cx={seed(i) * 82 - 41} cy={seed(i + 12) * 82 - 41} r={.4 + seed(i) * .58} fill={ice} />)}
        {rank < 7 ? (
          <g data-spin="21">
            {Array.from({ length: rank }, (_, i) =>
              <ellipse key={i} rx={19 + i * 3} ry={8 + i} transform={`rotate(${i * 33})`} fill="none" stroke={color} opacity=".65" />)}
          </g>
        ) : rank < 9 ? (
          <>
            <circle r="36" fill="#0a5472" />
            <g data-spin="9" fill="#56e4ac" stroke="#cbf5bb" strokeWidth=".7">
              <path d="M-35 -8Q-20 -32 -6 -26L-9 -20L6 -24L22 -11L15 -8L20 0L6 6L2 21L-8 29L-13 7L-27 0Z" />
              <path d="M26 4L34 9L23 24L13 23Z" />
            </g>
            <g data-spin="-14" fill="none" stroke="white" strokeWidth={rank === 8 ? 4 : 2} opacity=".7">
              <path d="M-34 -7Q-26 -19 -7 -12T30 -12M-24 20Q-16 8 0 15T32 13" />
            </g>
          </>
        ) : rank < 11 ? (
          Array.from({ length: rank - 5 }, (_, i) =>
            <g key={i} transform={`rotate(${i * 29 - 58}) scale(1 .53)`}>
              <g data-spin={58 - i * 8}>
                <circle r={18 + 5 * i} fill="none" stroke={ice} opacity=".6" />
                <ellipse cx={18 + 5 * i} rx="2.8" ry="5" fill={i % 2 ? gold : '#68ffbf'} />
              </g>
            </g>)
        ) : (
          <g data-spin={8 + rank * .28}>
            {Array.from({ length: 95 + rank * 2 }, (_, i) => {
              const r = seed(i) * (rank >= 19 ? 24 : 37);
              const a = i % 3 * tau / 3 + r / 8 + seed(i + 41) * .58;
              return <circle key={i} cx={r * cos(a)} cy={r * sin(a)} r={.45 + seed(i + 4)} fill={i % 4 ? color : 'white'} />;
            })}
            {rank >= 19 && Array.from({ length: 9 }, (_, i) =>
              <circle key={i} transform={`rotate(${i * 40})`} cx="31" r="3.1" fill="white" stroke={gold} strokeWidth="1.7" />)}
          </g>
        )}
        {(rank < 7 || rank >= 9) && <>
          <circle r={immortal ? 39 : 20} fill={`url(#${id}fire)`} />
          <circle r={immortal ? 9 + (rank - 33) * .8 : 4 + rank % 4} fill="#fffde6" />
        </>}
      </g>
      <circle r="41" fill={`url(#${id}fresnel)`} stroke="#c9ffff" strokeWidth="1.2" />
      <path d="M-34 -9A35 35 0 0 1 12 -33Q-16 -31 -34 -9" fill="#fff" opacity=".92" />
      <path d="M10 36Q30 30 35 12" fill="none" stroke="white" strokeWidth="1.7" />
      <ellipse cx="-20" cy="-23" rx="11" ry="4" transform="rotate(-32 -20 -23)" fill="white" opacity=".46" />
    </g>
  );
}

function starNet(s: Stage, id: string) {
  const power = s.landmarks.cellular_star_net;
  const ratio = clamp(s.awakenedCellsRatioPct / 100);
  const gap = 29 - ratio * 10 - power;
  const nodes = [];
  for (let row = 0; row < 240 / gap; row++) {
    for (let col = 0; col < 260 / gap; col++) {
      const i = row * 30 + col;
      const x = -130 + (col + (row % 2) * .5) * gap, y = -68 + row * gap;
      nodes.push(
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d={`M${gap} 0H0L${gap / 2} ${gap}M0 0L${-gap / 2} ${gap}`} fill="none" stroke={ice} strokeOpacity=".33" />
          <circle r={1.2 + ratio * .75 + power * .12} fill={i % 3 ? '#abfaff' : gold} opacity={.48 + seed(i) * .52} />
          {seed(i) < .17 + ratio * .22 && <>
            <circle r="5" fill={`url(#${id}fire)`} />
            {s.rank >= 14 && <circle r="3.6" stroke={ice} strokeWidth=".7" fill="none" />}
            {s.rank >= 17 && <ellipse rx="6" ry="2" transform="rotate(-32)" stroke={gold} strokeWidth=".8" fill="none" />}
          </>}
        </g>
      );
    }
  }
  return (
    <g clipPath={`url(#${id}cloth)`} opacity={s.scope === 'primary' ? .24 : s.scope === 'cells' ? 1 : .72 + power * .05}>
      <g data-shimmer="">{nodes}</g>
    </g>
  );
}

const robe = `M-13 -104C-12 -81 -36 -84 -63 -69C-88 -55 -87 -22 -101 17
  Q-124 94 -52 85C-91 91 -141 96 -139 125C-137 162 -58 157 0 160
  C58 157 137 162 139 125C141 96 91 91 52 85Q124 94 101 17
  C87 -22 88 -55 63 -69C36 -84 12 -81 13 -104Z`;

function figure(s: Stage, id: string) {
  const color = tint(s.rank, s.tribulationActive);
  const paint = (name: string) => `url(#${id}${name})`;
  const soul = s.landmarks.soul_anchor_pavilion;
  const gardens = s.landmarks.sanctuary_gardens;
  const vein = s.landmarks.spirit_vein_nexus;
  const metals = ['#875021', '#fff5b8', '#c48535', '#fff1ad', '#864522'];
  const gradients = {
    metal: metals, rim: ['#62dfef', 'white', color, '#247597', '#f4c57c'],
    silk: ['#78c5d1', '#21466a', '#081529', '#153353', '#071126', '#33778e'],
    petal: ['#ffdd90', '#328194', '#153553', '#08152d'],
  };
  return (
    <svg viewBox="-240 -236 480 472" className="size-full overflow-visible">
      <defs>
        {Object.entries(gradients).map(([name, stops]) =>
          <linearGradient key={name} id={id + name} x2={name === 'petal' ? 0 : 1} y2={name === 'silk' ? .34 : 1}>
            {stops.map((stop, i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={stop} />)}
          </linearGradient>)}
        <radialGradient id={id + 'head'} cx=".32" cy=".24" r=".79">
          <stop stopColor="#497797" /><stop offset=".28" stopColor="#1c3653" />
          <stop offset=".84" stopColor="#040d20" /><stop offset="1" stopColor={color} />
        </radialGradient>
        <radialGradient id={id + 'fire'}>
          <stop stopColor="#fffad1" /><stop offset=".29" stopColor={s.rank >= 33 ? gold : color} stopOpacity=".95" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'fresnel'}>
          <stop stopOpacity="0" /><stop offset=".68" stopColor="#020712" stopOpacity=".07" />
          <stop offset=".87" stopColor="#010920" stopOpacity=".73" />
          <stop offset=".96" stopColor={color} stopOpacity=".58" /><stop offset="1" stopColor="white" />
        </radialGradient>
        <clipPath id={id + 'glass'}><circle r="40" /></clipPath>
        <clipPath id={id + 'cloth'}><path d={robe} /></clipPath>
      </defs>
      <g transform="translate(0 -129)" opacity={.46 + soul * .09}>
        <circle r={64 + soul * 3} fill={paint('fire')} opacity=".55" />
        <circle r={45 + soul + (s.rank >= 26 ? 4 : 0)} fill="none" stroke={gold} strokeWidth={1 + soul * .34} />
        <circle r="55" fill="none" stroke={gold} strokeWidth="3" strokeDasharray="1 5" />
      </g>
      {Array.from({ length: 6 + gardens }, (_, i) => {
        const angle = 82 - i * 59 / (6 + gardens);
        return [-1, 1].map(side =>
          <path key={side * (i + 1)} transform={`translate(0 177) rotate(${side * angle}) scale(1 ${1 + .08 * gardens})`}
            d="M0 0Q-36 -30 0 -109Q36 -30 0 0" fill={paint('petal')} stroke={gardens ? '#78efcb' : gold} strokeWidth=".9" />);
      })}
      <path d={robe} fill={paint('silk')} stroke={paint('rim')} strokeWidth="2" />
      <ellipse cy="-166" rx="13" ry="12" fill={paint('head')} stroke={paint('rim')} />
      <path d="M-20 -153L21 -160M-12 -155H12" stroke={paint('metal')} strokeWidth="3" />
      <path d="M0 -156C-37 -155 -27 -114 -15 -104Q0 -87 15 -104C27 -114 37 -155 0 -156" fill={paint('head')} stroke={paint('rim')} strokeWidth="1.6" />
      <circle cy="-130" r="11" fill={paint('fire')} />
      <path d="M0 -137L3 -130L0 -123L-3 -130Z" fill="#fff1b5" />
      {[-1, 1].map(side =>
        <g key={side} transform={`scale(${side} 1)`}>
          <path d="M5 -121Q10 -118 16 -123" stroke="#c5f8ff" fill="none" opacity=".52" />
          <path d="M1 -153Q11 -138 23 -136Q22 -150 1 -153" fill="#08152b" />
          <path d="M17 -143Q33 -123 18 -98Q12 -85 47 -80" stroke={paint('rim')} fill="none" opacity=".68" />
          <path d="M19 -87Q14 -64 -9 -33L0 -14Q35 -53 46 -76Z" fill={paint('silk')} stroke={paint('metal')} strokeWidth="1.5" />
          <path d="M59 -70C85 -22 48 -7 58 45Q78 58 99 31Q97 91 42 78L40 40Q63 6 59 -70" fill={paint('silk')} />
          <path d="M73 -52Q79 -16 60 13M93 3Q87 38 64 45M95 57Q68 74 41 60" fill="none" stroke={paint('rim')} opacity=".59" />
          <path d="M0 96C64 89 126 82 136 121Q119 162 0 146L-50 130Z" fill={paint('head')} />
          <path d="M126 112Q56 91 -36 136M106 141Q66 145 15 139" fill="none" stroke={paint('rim')} opacity=".62" />
          <path d="M0 -88V34L88 125M0 -60Q66 -43 75 28Q81 60 38 59" fill="none" stroke={color}
            strokeWidth={1 + vein * .4} strokeDasharray="8 3" opacity={.24 + vein * .14} />
        </g>)}
      <circle cy="34" r="106" fill={paint('fire')} opacity={s.scope === 'primary' ? .92 : .63} />
      {s.rank >= 13 && starNet(s, id)}
      {portal(s.rank, color, id)}
      {[-1, 1].map(side =>
        <g key={side} transform={`scale(${side} 1)`} stroke={paint('metal')} fill={paint('head')}>
          <path d="M76 75C54 80 51 71 42 64L34 57Q28 56 31 62L38 74Q32 78 21 78L5 80
            Q0 81 4 84Q-1 86 4 89L11 90Q11 93 18 93L39 95Q51 95 60 89L76 88Z" />
          <path d="M4 84Q26 86 35 82M7 89Q24 91 35 88M38 74Q45 81 51 80" fill="none" strokeWidth=".8" />
          <path d="M72 64Q60 73 65 93L80 91L87 62Z" fill={paint('silk')} strokeWidth="2" />
        </g>)}
      <g transform="translate(0 178)" stroke={gold} strokeWidth=".85" fill={paint('petal')}>
        {[-1, 1].map(side =>
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M0 0Q49 -30 127 -23Q81 7 0 0" />
            <path d="M0 0Q26 -28 79 -30Q50 3 0 0" />
            <path d="M0 0Q8 -27 41 -33Q34 -4 0 0" />
          </g>)}
        <path d="M0 1Q-26 -17 0 -42Q26 -17 0 1" />
      </g>
    </svg>
  );
}


function mountScene(host: HTMLDivElement) {
  const back = host.querySelector('canvas')!.getContext('2d');
  const front = host.querySelector<HTMLCanvasElement>('canvas:last-child')!.getContext('2d');
  const rig = host.querySelector('div')!;
  if (!back || !front) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stage: Stage | undefined;
  let spins: SVGGElement[] = [], shimmer: SVGGElement | null = null;
  let width = 0, height = 0, scale = 1, frame = 0, last = 0, time = 0, pulse = -10;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  let visible = true;

  function draw(now: number) {
    frame = 0;
    if (!stage || document.hidden || !visible || !width || !height || !front || !back) return;
    const still = motion.matches;
    const dt = still || !last ? 0 : clamp((now - last) / 1000, 0, .05);
    last = now;
    time += dt;
    const t = still ? .12 : time;
    const ease = 1 - Math.exp(-5 * dt);
    x = still ? 0 : x + (targetX - x) * ease;
    y = still ? 0 : y + (targetY - y) * ease;
    const yaw = x * .23 + .11 * sin(t * .27);
    const pitch = y * -.14 - .22 + .05 * cos(t * .32);
    const lift = 6 * sin(t * 1.37);
    const color = tint(stage.rank, stage.tribulationActive);
    const project = camera(back, front, yaw, pitch);
    for (const c of [back, front]) {
      c.resetTransform();
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.translate(c.canvas.width / 2, c.canvas.height / 2);
      c.scale(scale, scale);
    }
    sky(back, stage, t, width, height, color);
    const law = stage.landmarks.law_equilibrium_dome;
    if (law || stage.rank >= 10) lawDome(back, project, stage.rank, law, t, color);
    if (stage.rank >= 23) ribbons(back, stage.fledglingColorLevel ?? 8, t, lift);
    back.save();
    back.translate(0, 201);
    back.scale(1, .14 - y * .035);
    glow(back, 0, 0, 181, color, .86);
    ring(back, 0, 0, 150, 150, gold, .72);
    ring(back, 0, 0, 162, 162, color, .78);
    dot(back, 0, 0, 114 - lift * 2, '#020712', .67 - lift * .04);
    back.restore();
    rig.style.transform = `translateY(${-lift / height * 100}%) rotateX(${-y * .11}rad) rotateY(${yaw * .72}rad)`;
    for (const g of spins) g.setAttribute('transform', `rotate(${t * Number(g.dataset.spin)})`);
    shimmer?.setAttribute('opacity', String(.82 + .18 * cos(t * 2)));
    cosmos(project, stage, t, color);
    if (stage.rank >= 33) crown(front, project, stage.immortalPotentialTier ?? 9, stage.rank, lift);
    const age = (time - pulse) / 1.24;
    if (!still && age < 1) burst(front, age, PIVOTAL_RANKS.has(stage.rank), lift);
    if (!still) frame = requestAnimationFrame(draw);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    if (motion.matches) pulse = -10;
    draw(performance.now());
  }

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = Math.min(w / 480, h / 472) || 1;
    width = w / fit;
    height = h / fit;
    scale = fit * dpr;
    for (const c of [back!, front!]) {
      c.canvas.width = Math.round(w * dpr);
      c.canvas.height = Math.round(h * dpr);
    }
    refresh();
  }

  function move(e: PointerEvent) {
    const rect = host.getBoundingClientRect();
    targetX = clamp((e.clientX - rect.left) / rect.width) * 2 - 1;
    targetY = clamp((e.clientY - rect.top) / rect.height) * 2 - 1;
  }
  function center() { targetX = targetY = 0; }

  const size = new ResizeObserver(resize);
  const viewport = new IntersectionObserver(entries => {
    visible = entries[0]?.isIntersecting ?? true;
    refresh();
  });
  size.observe(host);
  viewport.observe(host);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', center);
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', resize);
  resize();
  return {
    update(next: Stage) {
      if (
        stage &&
        stage.rank === next.rank &&
        stage.daoHeartScore === next.daoHeartScore &&
        stage.tribulationActive === next.tribulationActive &&
        stage.fledglingColorLevel === next.fledglingColorLevel &&
        stage.immortalPotentialTier === next.immortalPotentialTier &&
        stage.awakenedCellsRatioPct === next.awakenedCellsRatioPct &&
        stage.scope === next.scope &&
        stage.upgradePulseKey === next.upgradePulseKey &&
        stage.landmarks.sanctuary_gardens === next.landmarks.sanctuary_gardens &&
        stage.landmarks.spirit_vein_nexus === next.landmarks.spirit_vein_nexus &&
        stage.landmarks.astral_law_observatory === next.landmarks.astral_law_observatory &&
        stage.landmarks.soul_anchor_pavilion === next.landmarks.soul_anchor_pavilion &&
        stage.landmarks.cellular_star_net === next.landmarks.cellular_star_net &&
        stage.landmarks.law_equilibrium_dome === next.landmarks.law_equilibrium_dome
      ) {
        return;
      }
      if (stage && (next.rank !== stage.rank || next.upgradePulseKey > stage.upgradePulseKey)) pulse = time;
      stage = next;
      spins = Array.from(rig.querySelectorAll<SVGGElement>('[data-spin]'));
      shimmer = rig.querySelector('[data-shimmer]');
      if (!frame || motion.matches) refresh();
    },
    dispose() {
      stage = undefined;
      cancelAnimationFrame(frame);
      size.disconnect();
      viewport.disconnect();
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', center);
      motion.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('resize', resize);
    },
  };
}

export function InnerWorld3DStage(props: InnerWorld3DStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountScene>>(undefined);
  const id = useId();
  const { rank, realmNameAr, weatherTone, weatherLabelAr, daoHeartScore, scope } = props;
  const tone = { jade: '#70edbe', gold, danger: '#ff9aa9' }[weatherTone];

  useEffect(() => {
    const renderer = mountScene(host.current!);
    scene.current = renderer;
    return () => renderer?.dispose();
  }, []);
  useEffect(() => { scene.current?.update(props); }, [props]);

  return (
    <section dir="rtl" lang="ar" aria-label="العالم الداخلي" data-realm-tier={props.realmTier}
      className="@container isolate min-w-0 overflow-hidden rounded-2xl border border-cyan-100/20 text-[#edf5ff] not-italic tabular-nums"
      style={{ letterSpacing: 0, background: props.tribulationActive
        ? 'radial-gradient(ellipse, #331637, #100d26 56%, #070816)'
        : 'radial-gradient(ellipse, #102f47, #071329 54%, #030914)' }}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 text-sm">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 className="text-2xl leading-tight font-bold @lg:text-3xl" style={{ fontFamily: 'Amiri, serif' }}>{realmNameAr}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[#c2d9ee]">
            <span>
              رتبة <span dir="ltr" className="inline-block whitespace-nowrap font-semibold">{rank}/39</span>
            </span>
            {PIVOTAL_RANKS.has(rank) && <span className="rounded-md bg-amber-300/10 px-2 py-0.5 text-xs text-amber-200">تحول محوري</span>}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs @lg:flex-col @lg:items-end @lg:text-sm">
          <span className="rounded-full border bg-black/20 px-3 py-1 [overflow-wrap:anywhere]" style={{ color: tone, borderColor: tone + '66' }}>
            {weatherLabelAr}
          </span>
          <span>
            قلب الداو <span dir="ltr" className="inline-block whitespace-nowrap font-bold text-amber-200">{daoHeartScore}/100</span>
          </span>
        </div>
      </header>
      <div ref={host} role="img" aria-label={`صاقل في جلسة تأمل، ${notes[rank - 1]}`}
        className="relative h-[clamp(300px,94cqw,492px)] [perspective:900px]">
        <canvas className="absolute inset-0 size-full" />
        <div className="absolute inset-0 will-change-transform">{figure(props, id)}</div>
        <canvas className="pointer-events-none absolute inset-0 size-full" />
      </div>
      <footer className="px-2 pb-3 @lg:px-4">
        <p aria-live="polite" className="mb-3 text-center text-sm text-[#ffdfa1]">{notes[rank - 1]}</p>
        <div role="group" aria-label="نطاق العالم" className="grid grid-cols-3 gap-1 rounded-xl border border-sky-200/20 bg-black/25 p-1">
          {scopes.map(([key, label]) =>
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => props.onScopeChange(key)}
              className="min-h-[44px] min-w-0 cursor-pointer rounded-lg border border-transparent px-1 py-1 text-xs leading-relaxed font-semibold text-balance text-sky-100 hover:bg-sky-200/10 focus-visible:outline-2 focus-visible:outline-amber-200 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-300/15 aria-pressed:text-cyan-100 @lg:text-sm">
              {label}
            </button>)}
        </div>
      </footer>
    </section>
  );
}

export default InnerWorld3DStage;
