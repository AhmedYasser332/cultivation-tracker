import { FLEDGLING_SPECTRUM, IMMORTAL_POTENTIALS, PIVOTAL_RANKS } from '@/domain/inner-world';
import type { InnerWorld3DStageProps as Stage, InnerWorldActionEvent } from './InnerWorld3DStage';

type Context = CanvasRenderingContext2D;
const jade = '#71ffd1';
const { sin, cos, PI } = Math;
export const tau = 2 * PI;
export const gold = '#ffda87';
export const ice = '#95efff';
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const seed = (n: number) => (sin(n * 73.71 + 4) * 43758.54 % 1 + 1) % 1;

export function tint(rank: number, storm: boolean) {
  const hue = storm ? 343 + rank / 3 : rank >= 33 ? 27 + (rank - 33) * 4 : 155 + rank * 4;
  return `hsl(${hue} 90% 69%)`;
}

function dot(c: Context, x: number, y: number, r: number, color: string | CanvasGradient, alpha = 1) {
  c.globalAlpha = clamp(alpha);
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

function stroke(c: Context, color: string | CanvasGradient, width: number, alpha: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.globalAlpha = clamp(alpha);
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
  const count = rank === 1 ? 0 : 1 + Math.floor(rank / 7) + Math.floor(observatory / 3);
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
  FLEDGLING_SPECTRUM.forEach(({ hex }, i) => {
    if (i >= level) hex = "#44586e";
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
    c.globalAlpha = i < level ? .78 : .13;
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
  glow(c, 0, 0, 154 + 210 * u, '#fffbe3', (1 - u) ** 4);
  c.save();
  c.scale(1, .055 + u * .14);
  glow(c, 0, 0, 315, '#fffde5', (1 - u) ** 4);
  c.restore();
  ring(c, 0, 0, r * .76, r * .76, jade, 1 - u);
  ring(c, 0, 0, r * .76 + 3, r * .76 + 3, ice, .65 * (1 - u));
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

function astrolabe(c: Context, project: Project, t: number, color: string) {
  for (let band = 0; band < 2; band++) {
    const spin = (band ? -.046 : .032) * t;
    const radius = band ? 237 : 207;
    const point = (a: number, r = radius) =>
      project(r * cos(a), r * sin(a) + 23, -132 + r * .2 * sin(a + spin));
    const ink = band ? gold : color;
    c.beginPath();
    for (let i = 0; i <= 128; i++) {
      const p = point(spin + i * tau / 128);
      c.lineTo(p.x, p.y);
    }
    stroke(c, ink, .85, .28);
    c.beginPath();
    for (let i = 0; i < 96; i++) {
      const a = spin + i * tau / 96;
      const p = point(a), q = point(a, radius - (i % 12 ? 4 : 13));
      c.moveTo(p.x, p.y);
      c.lineTo(q.x, q.y);
      if (i % 12) continue;
      const end = point(a + tau / 8, radius - 13);
      c.lineTo(end.x, end.y);
    }
    stroke(c, ink, 1, .32);
    for (let i = 0; i < 8; i++) {
      const a = spin + i * tau / 8;
      const p = point(a);
      glow(c, p.x, p.y, 9, ink, .6);
      dot(c, p.x, p.y, 1.65, '#fff8dc', .9);
    }
  }
}

function fireflies(project: Project, t: number, color: string) {
  for (let i = 0; i < 42; i++) {
    const u = (seed(i + 61) + t * (.032 + seed(i) * .046)) % 1;
    const a = i * 2.4 + t * .16 + .33 * sin(u * 9 + i);
    const r = 80 + seed(i + 7) * 135;
    const p = project(r * cos(a), 212 - u * 426, r * sin(a));
    const light = p.alpha * sin(PI * u) * (.73 + .26 * sin(i + t * 2));
    const size = p.scale * (.74 + seed(i + 31) * 1.25);
    glow(p.c, p.x, p.y, size * 6, i % 3 ? color : gold, light * .8);
    dot(p.c, p.x, p.y, size, i % 3 ? '#eaffff' : gold, light);
  }
}

// The final control point is the Dantian in screen space, even as the camera turns.
function inflow(c: Context, project: Project, coreY: number, t: number, color: string,
  kind: 'idle' | 'upgrade' | 'vortex', progress = 0) {
  const idle = kind === 'idle', rising = kind === 'upgrade';
  const count = idle ? 8 : rising ? 36 : 68;
  for (let i = 0; i < count; i++) {
    const head = idle ? (t * .24 + seed(i)) % 1 : clamp(progress * 1.32 - seed(i) * .32);
    if (!head || head === 1) continue;
    const sample = (u: number) => {
      const a = i * 2.4 + u * (idle ? 2.9 : 6.8) + t * .21;
      const r = (1 - u) * (210 + seed(i + 3) * 95);
      const y = rising ? (1 - u) * (137 + 24 * sin(a)) : r * .73 * sin(a);
      return project(r * cos(a), y, r * (rising ? .64 * sin(a) : .38 * cos(a + i)));
    };
    const ink = i % 3 ? color : gold;
    const light = Math.min(1, head * 6, (1 - head) * 5) * (idle ? .8 : 1);
    const tail = Math.max(0, head - (idle ? .26 : .084));
    const start = sample(tail), p = sample(head);
    const trail = c.createLinearGradient(start.x, start.y + coreY, p.x, p.y + coreY);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(1, ink);
    c.beginPath();
    for (let j = 0; j <= 12; j++) {
      const q = sample(tail + (head - tail) * j / 12);
      c.lineTo(q.x, coreY + q.y);
    }
    if (idle) stroke(c, trail, 4, light * .16);
    stroke(c, trail, idle ? 1.25 : 1.8, light);
    glow(c, p.x, p.y + coreY, 9 * p.scale, ink, light);
    dot(c, p.x, p.y + coreY, 1.6 * p.scale, 'white', light);
  }
}

export interface Ripple { x: number; y: number; start: number }

function ripple(c: Context, project: Project, tap: Ripple, u: number, color: string) {
  const r = 5 + 125 * (1 - (1 - u) ** 3);
  c.save();
  c.translate(tap.x, tap.y);
  glow(c, 0, 0, r, color, .56 * (1 - u) ** 3);
  c.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = i * tau / 72;
    const p = project(r * cos(a), .55 * r * sin(a), .83 * r * sin(a));
    c.lineTo(p.x, p.y);
  }
  stroke(c, color, 6, .24 * (1 - u));
  stroke(c, '#ddfffa', 1.6, 1 - u);
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4, d = r * (.42 + seed(i) * .8);
    const p = project(d * cos(a), .65 * d * sin(a) - 51 * u, d * sin(a));
    glow(c, p.x, p.y, 7, i % 2 ? gold : ice, 1 - u);
    dot(c, p.x, p.y, 1.7 * p.scale, '#fffde4', 1 - u);
  }
  c.restore();
}

function refine(c: Context, u: number, accent: string, lift: number) {
  const light = sin(PI * u) ** .65;
  const r = 70 + 152 * (1 - (1 - u) ** 3);
  c.save();
  c.translate(0, -50 - lift);
  c.globalCompositeOperation = 'lighter';
  glow(c, 0, 0, r * 1.24, accent, light * .6);
  for (let i = 0; i < 4; i++) {
    const ink = [accent, ice, '#ccaaff', accent][i]!;
    ring(c, 0, 0, r - 11 * i, r * .82 - 8 * i, ink, light * .63);
    for (const side of [-1, 1]) {
      const end = side * (r + i * 13), y = -130 + i * 40 + 29 * cos(6 * u + i);
      const silk = c.createLinearGradient(0, 0, end, y);
      silk.addColorStop(0, accent);
      silk.addColorStop(.62, ink);
      silk.addColorStop(1, 'transparent');
      c.beginPath();
      c.moveTo(0, 82);
      c.bezierCurveTo(end * .83, 66, end * .38, y - 12, end, y);
      c.bezierCurveTo(end * .53, y + 45, end * .96, 90, 0, 82);
      c.fillStyle = silk;
      c.globalAlpha = light * .55;
      c.fill();
      stroke(c, silk, 2, light);
    }
  }
  c.restore();
}

function scan(c: Context, scope: Stage['scope'], u: number, coreY: number) {
  const [radius, ink] = ({ primary: [65, gold], cells: [162, ice], total: [236, jade] } as const)[scope];
  const r = 8 + radius * (1 - (1 - u) ** 3), light = sin(PI * u);
  const band = c.createRadialGradient(0, coreY, r * .64, 0, coreY, r);
  band.addColorStop(0, 'transparent');
  band.addColorStop(1, ink);
  dot(c, 0, coreY, r, band, .38 * light);
  ring(c, 0, coreY, r, r, ink, light);
  ring(c, 0, coreY, r - 6, r - 6, '#ffffff', light * .7);
}

function ascension(c: Context, project: Project, s: Stage, t: number, age: number, lift: number, duration: number) {
  if (age >= duration) return;
  const coreY = (s.rank === 1 ? -50 : 34) - lift;
  if (age >= .7) {
    burst(c, (age - .7) / (duration - .7), PIVOTAL_RANKS.has(s.rank), s.rank === 1 ? lift + 84 : lift);
    return;
  }
  const u = age / .7;
  inflow(c, project, coreY, t, ice, 'vortex', u);
  for (let i = 0; i < 4; i++) {
    const r = 24 + (195 + 35 * i) * (1 - u ** 1.55);
    ring(c, 0, coreY, r, r, i % 2 ? gold : ice, .28 + .65 * u);
  }
  glow(c, 0, coreY, 85 + 92 * u, gold, u);
  glow(c, 0, coreY, 114, 'white', u ** 2);
}

export interface Reaction {
  kind: InnerWorldActionEvent['kind'];
  accentHex?: string;
  start: number;
}

function reactToAction(back: Context, front: Context, project: Project, s: Stage,
  t: number, lift: number, action: Reaction) {
  const age = t - action.start;
  const coreY = (s.rank === 1 ? -50 : 34) - lift;
  switch (action.kind) {
    case 'pill':
    case 'claim':
    case 'equip':
    case 'deed':
    case 'tap':
    case 'upgrade': {
      if (age >= 1.4) return;
      const u = age / 1.4;
      for (const [delay, ink] of [[0, gold], [.12, jade]] as const) {
        if (u < delay) continue;
        const v = (u - delay) / (1 - delay);
        const r = 43 + 227 * (1 - (1 - v) ** 3);
        glow(front, 0, coreY, r, ink, .38 * (1 - v) ** 3);
        ring(front, 0, coreY, r, r, ink, 1 - v);
        ring(front, 0, coreY, r - 4, r - 4, ink, .62 * (1 - v));
      }
      inflow(front, project, coreY, t, jade, 'upgrade', u);
      glow(front, 0, coreY, 86, jade, sin(u * PI) * .54);
      break;
    }
    case 'refine': {
      const accent = action.accentHex;
      const ink = accent && /^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(accent) ? accent : gold;
      if (age < 1.6) refine(back, age / 1.6, ink, lift);
      break;
    }
    case 'scope':
      if (age < .9) scan(front, s.scope, age / .9, coreY);
      break;
    case 'breakthrough':
      ascension(front, project, s, t, age, lift, 1.8);
  }
}

interface Frame {
  width: number;
  height: number;
  fit: number;
  scale: number;
  x: number;
  y: number;
  t: number;
  cinematicAge: number;
  action?: Reaction;
  ripples: Ripple[];
}

export function renderScene(back: Context, front: Context, s: Stage, frame: Frame) {
  const { width, height, scale, x, y, t, cinematicAge, action, ripples } = frame;
  const yaw = x * .14 + .064 * sin(t * .27);
  const pitch = -y * .08 - .22 + .05 * cos(t * .32);
  const breath = sin(t * 1.37);
  const lift = 4.5 * breath / Math.max(.4, frame.fit);
  const color = tint(s.rank, s.tribulationActive);
  const project = camera(back, front, yaw, pitch);
  for (const c of [back, front]) {
    c.resetTransform();
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.translate(c.canvas.width / 2, c.canvas.height / 2);
    c.scale(scale, scale);
  }
  sky(back, s, t, width, height, color);
  astrolabe(back, project, t, color);
  const law = s.landmarks.law_equilibrium_dome;
  if (law || s.rank >= 10) lawDome(back, project, s.rank, law, t, color);
  if (s.rank === 23) ribbons(back, s.fledglingColorLevel ?? 0, t, lift);
  back.save();
  back.translate(0, 201);
  back.scale(1, .14 - y * .035);
  glow(back, 0, 0, 181 - breath * 12, color, .8 - .16 * breath);
  ring(back, 0, 0, 150, 150, gold, .72);
  ring(back, 0, 0, 162, 162, color, .78);
  dot(back, 0, 0, 114 - lift * 2, '#020712', .67 - lift * .04);
  back.restore();
  cosmos(project, s, t, color);
  fireflies(project, t, color);
  if (s.rank > 1) {
    inflow(front, project, 34 - lift, t, color, 'idle');
    glow(front, 0, 34 - lift, 72 + 9 * breath, color, .14 + .08 * breath);
  }
  if (s.rank === 33) crown(front, project, s.immortalPotentialTier ?? 0, s.rank, lift);
  if (s.mode === 'breakthrough') {
    glow(back, 0, -24, 240, gold, .24 * clamp((cinematicAge - .7) / .55));
    ascension(front, project, s, t, cinematicAge, lift, 1.25);
  }
  if (action) reactToAction(back, front, project, s, t, lift, action);
  for (const tap of ripples) ripple(front, project, tap, (t - tap.start) / .85, color);
  return { lift, yaw };
}
