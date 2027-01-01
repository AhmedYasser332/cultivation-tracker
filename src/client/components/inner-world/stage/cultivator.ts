import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Euler, Float32BufferAttribute, Group, InstancedMesh, Line, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, PlaneGeometry, Points, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, IcosahedronGeometry, type Curve, LineSegments, LineBasicMaterial, AdditiveBlending, type Material, type ColorRepresentation } from 'three';
const { sin, cos, PI, exp, pow } = Math, tau = PI * 2;
import type { StageScope } from './recipes';
import { createShaderFactory, type ShaderFactory } from './shaders';
export type XYZ = [number, number, number];
type Surface = (u: number, t: number) => XYZ;
type Path = XYZ[] | Curve<Vector3>;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const seed = (i: number) => (sin(i * 73.71 + 4) * 43758.54 % 1 + 1) % 1;
function series(n: number, fn: (i: number, t: number) => XYZ): XYZ[];
function series<A>(n: number, fn: (i: number, t: number) => A): A[];
function series<A>(n: number, fn: (i: number, t: number) => A) {
  return Array.from({ length: n }, (_, i) => fn(i, i / Math.max(1, n - 1)));
}
function put<O extends Object3D>(parent: Object3D, obj: O, xyz: XYZ = [0, 0, 0]) {
  parent.add(obj);
  obj.position.set(...xyz);
  return obj;
}
const group = (parent: Object3D, xyz?: XYZ) => put(parent, new Group(), xyz);
const mesh = <M extends Material>(parent: Object3D, geo: BufferGeometry, mat: M, xyz?: XYZ) => put(parent, new Mesh(geo, mat), xyz);
function basic(c: ColorRepresentation, gain = 1) {
  return new MeshBasicMaterial({ color: new Color(c).multiplyScalar(gain), side: DoubleSide });
}
function ball<M extends Material>(parent: Object3D, xyz: XYZ, scale: number | XYZ, mat: M) {
  const obj = mesh(parent, new SphereGeometry(1, 12, 8), mat, xyz);
  if (Array.isArray(scale)) obj.scale.set(...scale);
  else obj.scale.setScalar(scale);
  return obj;
}
function ring<M extends Material>(parent: Object3D, xyz: XYZ, r: number, w: number, mat: M, tilt = 0, sides = 48) {
  const obj = mesh(parent, new TorusGeometry(r, w, 3, Math.min(48, sides)), mat, xyz);
  obj.rotation.x = tilt;
  return obj;
}
const curve = (pts: XYZ[]) => new CatmullRomCurve3(pts.map(p => v(...p)));
const tubeGeo = (pts: Path, width: number, n = 36, rSeg = 7) =>
  new TubeGeometry(Array.isArray(pts) ? curve(pts) : pts, Math.max(6, Math.ceil(n * .56)), width, Math.min(3, rSeg));
const tube = <M extends Material>(parent: Object3D, pts: Path, width: number, mat: M, n = 40) => mesh(parent, tubeGeo(pts, width, n), mat);

function surface(nx: number, ny: number, fn: Surface) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, w = j / ny, a = j * (nx + 1) + i, b = a + nx + 1;
    pos.push(...fn(u, w));
    uv.push(u, w);
    if (i < nx && j < ny) idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Merge same-material BufferGeometries into a single draw call (cuts 120+ meshes down to ~10).
function mergeGeos(list: BufferGeometry[]) {
  const valid = list.filter(Boolean);
  let totalV = 0, totalI = 0;
  const prepared = valid.map(raw => {
    const g = raw;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2));
    }
    const vc = g.attributes.position!.count;
    const ic = g.index ? g.index.count : vc;
    totalV += vc;
    totalI += ic;
    return g;
  });
  const pos = new Float32Array(totalV * 3);
  const norm = new Float32Array(totalV * 3);
  const uv = new Float32Array(totalV * 2);
  const idx = new Uint32Array(totalI);
  let vOff = 0, iOff = 0;
  for (const g of prepared) {
    const vc = g.attributes.position!.count;
    pos.set(g.attributes.position!.array, vOff * 3);
    norm.set(g.attributes.normal!.array, vOff * 3);
    uv.set(g.attributes.uv!.array, vOff * 2);
    if (g.index) {
      const arr = g.index.array;
      for (let i = 0; i < arr.length; i++) idx[iOff + i] = arr[i]! + vOff;
      iOff += arr.length;
    } else {
      for (let i = 0; i < vc; i++) idx[iOff + i] = vOff + i;
      iOff += vc;
    }
    vOff += vc;
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(norm, 3));
  out.setAttribute('uv', new BufferAttribute(uv, 2));
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

function xf(geo: BufferGeometry, pos: XYZ, rot?: XYZ | null, scl?: XYZ | number) {
  const m = new Matrix4();
  const q = new Quaternion().setFromEuler(new Euler(...(rot || [0, 0, 0])));
  const s = Array.isArray(scl) ? v(...scl) : v(scl ?? 1, scl ?? 1, scl ?? 1);
  m.compose(v(...(pos || [0, 0, 0])), q, s);
  geo.applyMatrix4(m);
  return geo;
}

function points<M extends Material>(parent: Object3D, coords: XYZ[], mat: M) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(coords.flat(), 3));
  geo.setAttribute('seed', new Float32BufferAttribute(series(coords.length, i => seed(i + 19)), 1));
  const cloud = put(parent, new Points(geo, mat));
  cloud.frustumCulled = false;
  return cloud;
}
function dispose(root: Object3D) {
  const resources = new Set<Material | BufferGeometry>();
  root.traverse(obj => {
    if (obj instanceof Mesh || obj instanceof Points || obj instanceof Line) {
      resources.add(obj.geometry);
      for (const mat of [obj.material].flat()) resources.add(mat);
    }
    if (obj instanceof InstancedMesh) obj.dispose();
  });
  resources.forEach(r => r.dispose());
  root.removeFromParent();
}

function profile(rows: number[][], t: number) {
  const k = t * (rows.length - 1), i = Math.floor(k), f = k - i;
  const at = (j: number) => rows[Math.max(0, Math.min(rows.length - 1, i + j))]!;
  return at(0).map((b, l) => {
    const a = at(-1)[l]!, c = at(1)[l]!, d = at(2)[l]!;
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * b - a - 3 * c + d)));
  }) as [number, number, number, number, number?];
}
function loftGeo(rows: number[][], fn: ((p: XYZ, a: number, t: number) => XYZ) | null, n = 48) {
  const shape: Surface = (u, t) => {
    const [y, rx, rz, z = 0, x = 0] = profile(rows, t), a = (u - .5) * tau;
    const p: XYZ = [x + rx * sin(a), y, z + rz * cos(a)];
    return fn ? fn(p, a, t) : p;
  };
  return Object.assign(surface(Math.ceil(n * .55), rows.length * 2, shape), { sample: shape });
}
function lockGeo(pts: XYZ[], width: number, taper = 1, segs = 24) {
  segs = Math.ceil(segs * .55);
  const path = curve(pts), frames = path.computeFrenetFrames(segs, false);
  return surface(5, segs, (u, t) => {
    const i = Math.round(segs * t), r = width * (1 - taper * t * t), a = tau * u;
    return path.getPointAt(t).addScaledVector(frames.normals[i]!, r * cos(a))
      .addScaledVector(frames.binormals[i]!, r * .72 * sin(a)).toArray();
  });
}
function crystal(parent: Object3D, xyz: XYZ, size: XYZ, mat: Material) {
  const obj = mesh(parent, new OctahedronGeometry(1), mat, xyz);
  obj.scale.set(...size);
  return obj;
}
export { v, seed, series, put, group, mesh, basic, ball, ring, curve, tube, tubeGeo, surface, mergeGeos, xf, points, dispose, crystal };

type Fabrics = ReturnType<typeof fabrics>;
function sculptHead(root: Object3D, m: Fabrics) {
  const { skin, hair, strand, gold } = m;
  const head = group(root, [0, 3.31, .025]);
  head.rotation.x = .075;
  const skinParts = [], hairParts = [], strandParts = [], goldParts = [];

  // Completely faceless (مطموس الوجه) smooth sculptural head silhouette — zero eyes, brows, nose, or mouth.
  const profileRows = [
    [-.385, .030, .034, .142], [-.355, .118, .126, .098], [-.302, .182, .184, .050],
    [-.225, .234, .234, .008], [-.120, .272, .274, -.012], [-.025, .290, .296, -.024],
    [.105, .302, .314, -.034], [.244, .266, .272, -.038], [.328, .186, .192, -.040], [.388, .006, .006, -.046]
  ];
  const faceGeo = loftGeo(profileRows, ([x, y, z]) => [x, y, z], 72);
  skinParts.push(faceGeo);

  // Subtle ear silhouettes without facial features.
  for (const s of [-1, 1]) {
    skinParts.push(xf(new SphereGeometry(1, 14, 10), [s * .274, -.068, -.018], [0, 0, -s * .20], [.038, .072, .042]));
  }

  // Neat short-to-medium masculine hair (cropped cleanly around temples and nape — zero long hair).
  const cap: Surface = (u, t) => {
    const a = (u - .5) * tau;
    const f = cos(a);
    // Higher forehead hairline in front, clean tapered crop down to mid-nape in back.
    const base = .155 + .185 * (f - 1) - .030 * exp(-a * a * 18) - .035 * pow(sin(a), 4);
    const h = base + (.432 - base) * t;
    const r = Math.sqrt(Math.max(.003, 1 - pow((h - .038) / .408, 2))) + .012 * sin(18 * a);
    return [.318 * sin(a) * r, h, -.052 + .338 * cos(a) * r - .022 * t];
  };
  hairParts.push(surface(40, 13, cap));
  for (let i = 0; i < 16; i++) {
    strandParts.push(tubeGeo(series(9, (_, t) => cap(i / 16, .94 * t)), .0030, 12, 5));
  }

  // Clean masculine sideburns & short tapered back hairline (stops neatly above collar).
  for (const s of [-1, 1]) {
    hairParts.push(lockGeo([
      [s * .252, .135, .142], [s * .282, .032, .118], [s * .274, -.078, .098], [s * .246, -.168, .102]
    ], .032, .35, 14));
    for (let i = 0; i < 4; i++) {
      const x = s * (.048 + i * .062);
      hairParts.push(lockGeo([
        [x * .72, .22, -.25], [x, .04, -.312], [x * 1.02, -.14, -.305], [x * .92, -.29, -.258]
      ], .052 - i * .004, .58, 14));
    }
  }

  // Subtle masculine cultivator headband circlet (minimal brushed gold band, no feminine hairpin/topknot).
  goldParts.push(xf(new TorusGeometry(.302, .0095, 4, 40), [0, .188, -.030], [PI / 2 + .08, 0, 0], [1, 1.04, 1]));

  // Sculpted dignified masculine beard (لحية) wrapping smoothly along lower jaw and chin (no mouth/nose features).
  const beardGeo = surface(28, 12, (u, t) => {
    // u sweeps from left temple-jaw (-1.18 rad) across front chin (0) to right temple-jaw (+1.18 rad).
    const a = (u - .5) * 2.36;
    const ca = cos(a), sa = sin(a);
    const chinFocus = pow(Math.max(0, ca), 1.45);
    // Top edge follows clean cheek-jawline; bottom edge tapers to a neat rounded full beard below chin.
    const yTop = -.155 - .072 * chinFocus;
    const yBot = -.345 - .175 * chinFocus;
    const y = yTop + (yBot - yTop) * t;
    // Full natural masculine volume tapering cleanly at the bottom edge.
    const fullness = Math.sin(t * PI * .88);
    const rx = (.264 * (1 - .36 * t * t) + .022 * fullness) * (.86 + .14 * Math.abs(sa));
    const rz = .272 * (1 - .28 * t * t) + (.042 + .046 * chinFocus) * fullness;
    const wave = .006 * sin(a * 14 + t * 5) * fullness;
    const zOff = -.004 + .052 * t * chinFocus;
    return [sa * rx, y, zOff + ca * (rz + wave)];
  });
  hairParts.push(beardGeo);

  // Sculpted beard texture strands along chin contour for crisp 3D depth under lighting.
  for (let i = -3; i <= 3; i++) {
    const a = i * .26;
    const ca = cos(a), sa = sin(a);
    strandParts.push(lockGeo([
      [sa * .24, -.215, .01 + ca * .26],
      [sa * .22, -.325, .03 + ca * .295],
      [sa * .14, -.445 - .05 * ca, .045 + ca * .255]
    ], .0055, .65, 10));
  }

  mesh(head, mergeGeos(skinParts), skin);
  mesh(head, mergeGeos(hairParts), hair);
  mesh(head, mergeGeos(strandParts), strand);
  mesh(head, mergeGeos(goldParts), gold);
  return head;
}

function buildBodyAndRobes(root: Object3D, m: Fabrics, F: ShaderFactory) {
  const { navy, lining, jade, cuff, gold, silver, skin } = m;
  const skinParts = [], navyParts = [], liningParts = [], jadeParts = [], goldParts = [], silverParts: BufferGeometry[] = [], cuffParts = [];

  // Tapered neck seamlessly tucked into high inner jade collar.
  skinParts.push(loftGeo([
    [2.64, .24, .20], [2.79, .168, .156], [2.97, .152, .158], [3.15, .186, .182]
  ], null, 32));
  jadeParts.push(loftGeo([
    [2.68, .245, .208], [2.78, .205, .188], [2.86, .182, .178]
  ], null, 36));

  // Separate translucent-capable torso mesh (so Rank 1 can reveal internal branching meridians!).
  const torso = mesh(root, loftGeo([
    [.90, .62, .42], [1.32, .64, .43], [1.66, .51, .36], [1.92, .51, .37],
    [2.24, .58, .396], [2.50, .65, .380], [2.63, .68, .292], [2.74, .45, .236], [2.82, .20, .174]
  ], ([x, y, z], a, t) => [x, y, z + .018 * sin(a * 15 + t * 4) * sin(t * PI)], 48), F.silk('#12355c'));
  torso.material.transparent = true;
  torso.renderOrder = -1;

  // Sculpted waist sash & flush gold belt bands.
  liningParts.push(loftGeo([
    [1.42, .568, .406], [1.51, .556, .400], [1.67, .542, .386], [1.73, .534, .386]
  ], null, 40));
  for (const y of [1.465, 1.505, 1.695]) {
    goldParts.push(xf(new TorusGeometry(.552, .0105, 3, 36), [0, y, 0], [PI / 2, 0, 0], [1, .735, 1]));
  }

  for (const s of [-1, 1]) {
    // Flush crossed V-collar lapels (jiaoling) with embroidered gold brocade trim hugging cloth cleanly.
    const lapel: Surface = (u, t) => {
      const [x, y, z, w] = profile([
        [.025, 2.850, -.210, .122], [.205, 2.846, -.055, .132], [.258, 2.772, .176, .150],
        [.274, 2.574, .378, .175], [.158, 2.345, .450, .175], [-.014, 2.104, .455, .166],
        [-.204, 1.900, .392, .148], [-.424, 1.698, .238, .108]
      ], t);
      return [s * (x + (u - .5) * w), y - (u - .5) * w * .55, z + .020 * sin(u * PI) + s * .018];
    };
    jadeParts.push(surface(5, 22, lapel));
    for (const u of [0, .14, .92, 1]) {
      const g = tubeGeo(series(22, (_, t) => lapel(u, t)), u === 0 ? .011 : .0055, 22, 6);
      (u === .14 ? silverParts : goldParts).push(g);
    }

    // Softly draped upper sleeve transitioning down into gravity-draped silk wide cuff (NO boxy upright blocks!).
    const sleeveGeo = loftGeo([
      [1.18, .08, .08, .35, .72], [1.26, .24, .24, .34, .79], [1.42, .30, .32, .27, .83],
      [1.68, .32, .34, .11, .85], [2.02, .26, .29, .02, .80], [2.34, .245, .285, 0, .72],
      [2.55, .22, .235, 0, .63], [2.67, .14, .145, 0, .57], [2.71, .045, .045, 0, .51]
    ], ([x, y, z], a, t) => {
      const fold = .032 * sin(a * 10 + t * 7) * sin(t * PI);
      return [s * (x + fold * sin(a)), y, z + fold * cos(a)];
    }, 36);
    navyParts.push(sleeveGeo);
    for (const u of [.46, .64, .74]) {
      const g = tubeGeo(series(20, (_, t) => sleeveGeo.sample(u + .045 * sin(4 * t), .14 + t * .68)), .0065, 20, 5);
      (u === .64 ? goldParts : liningParts).push(g);
    }

    // Layered shoulder mantle with sleek scalloped brocade edge.
    const mantle: Surface = (u, t) => {
      const a = (u - .5) * 3.75;
      return [s * (.34 + .33 * t + (.10 + t * .20) * cos(a)), 2.72 - .095 * t - .23 * t * t - .08 * cos(3 * a) * t * t,
      (.23 + .09 * t) * sin(a) + .048];
    };
    liningParts.push(surface(15, 6, mantle));
    goldParts.push(tubeGeo(series(28, (_, u) => mantle(u, 1)), .0095, 28, 6));

    // Gravity-draped wide silk forearm cuffs hanging softly downward over thighs & lotus (zero vertical shields!).
    const cuffFn: Surface = (u, t) => {
      const a = tau * u;
      const topBias = cos(a) > 0 ? .42 : 1.18;
      const r = (.125 + .145 * sin(t * PI * .86)) * topBias + .012 * sin(8 * a + 5 * t);
      const sag = -(.18 * t * t) * (1 - cos(a)) * .5;
      return [s * (.90 - .44 * t), 1.44 - .05 * t + r * cos(a) + sag, .28 + .54 * t + r * sin(a) * .82];
    };
    cuffParts.push(surface(20, 11, cuffFn));
    for (const t of [.86, .99]) {
      const g = tubeGeo(series(34, (_, u) => cuffFn(u, t)), .009, 34, 6);
      (t === .86 ? silverParts : goldParts).push(g);
    }

    // Refined sculpted meditation hands resting naturally palm-up in lap beneath Dantian.
    const hx = s * .46, hy = 1.385, hz = .86;
    skinParts.push(xf(new SphereGeometry(1, 18, 12), [hx - s * .135, hy, hz + .01], [0, 0, s * .05], [.225, .072, .115]));
    for (let i = 0; i < 4; i++) {
      const fx = -.42 + .022 * Math.abs(i - 1), fz = .102 - i * .050;
      skinParts.push(lockGeo([
        [hx - s * .205, hy, hz + fz], [hx - s * .305, hy - .002, hz + fz + .012],
        [hx + s * (fx + .03), hy + .016, hz + fz + .006], [hx + s * fx, hy + .035, hz + fz]
      ], .027, .42, 14));
    }
    skinParts.push(lockGeo([
      [hx - s * .14, hy + .02, hz - .05], [hx - s * .19, hy + .085, hz - .068],
      [hx - s * .25, hy + .135, hz - .058], [hx - s * .31, hy + .132, hz - .05]
    ], .038, .48, 14));
  }

  // Unified gracefully draped lotus-seated robe skirt wrapping crossed knees smoothly onto lotus petals
  // (replaces stacked inner-tube sausages and removes the floating center bowtie flap).
  const skirtGeo = loftGeo([
    [.68, 1.38, 1.06, .18], [.78, 1.36, 1.08, .20], [.92, 1.24, 1.04, .24],
    [1.06, 1.04, .92, .22], [1.24, .78, .66, .12], [1.43, .58, .43, .02]
  ], ([x, y, z], a, t) => {
    const kneeBulge = .16 * exp(-pow(Math.abs(a) - 1.12, 2) * 3.8) * sin(t * PI);
    const lapDip = -.08 * exp(-a * a * 4.5) * sin(t * PI);
    const pleat = (.042 * cos(11 * a + t * 5) + .018 * sin(19 * a - t * 8)) * (1 - t * .68);
    return [x * (1 + kneeBulge + pleat), y + lapDip * .4, z * (1 + kneeBulge * .7 + pleat)];
  }, 64);
  navyParts.push(skirtGeo);
  // Flowing inner-lap silk drape & inlaid gold hem trim hugging the lotus cushion.
  liningParts.push(loftGeo([
    [.66, 1.26, .96, .20], [.82, 1.12, .94, .26], [1.04, .88, .78, .22], [1.34, .59, .45, .06]
  ], ([x, y, z], a, t) => [x, y + .035 * cos(a * 2) * (1 - t), z + .05 * cos(a) * (1 - t)], 48));
  goldParts.push(tubeGeo(series(56, (_, u) => skirtGeo.sample(u, .06)), .011, 56, 6));
  silverParts.push(tubeGeo(series(48, (_, u) => skirtGeo.sample(u, .14)), .0065, 48, 5));

  mesh(root, mergeGeos(skinParts), skin);
  mesh(root, mergeGeos(navyParts), navy);
  mesh(root, mergeGeos(liningParts), lining);
  mesh(root, mergeGeos(jadeParts), jade);
  mesh(root, mergeGeos(cuffParts), cuff);
  mesh(root, mergeGeos(goldParts), gold);
  mesh(root, mergeGeos(silverParts), silver);
  return torso;
}

function pedestal(parent: Object3D, F: ShaderFactory) {
  const lotus = group(parent), discs = [];
  for (let j = 0; j < 3; j++) {
    const n = 18 - j * 3, material = F.silk(['#104562', '#156779', '#249a8c'][j]!, 'petal');
    const geo = surface(6, 8, (u, t) => {
      const a = u * 2 - 1, span = pow(Math.max(0, sin(PI * t)), .73);
      const r = .214 + (1.92 - .31 * j) * t;
      return [a * span * (.46 - .032 * j), .31 + .112 * j - .124 * sin(PI * t) +
        (.195 + .102 * j) * t * t + .137 * a * a * span + .052 * cos(5 * a) * span + .02 * cos(a * 18) * span, r];
    });
    const petals = put(lotus, new InstancedMesh(geo, material, n));
    const petal = new Object3D();
    for (let i = 0; i < n; i++) {
      petal.rotation.y = (i + j * .51) * tau / n;
      petal.scale.z = 1 + .036 * cos(i * 4);
      petal.updateMatrix();
      petals.setMatrixAt(i, petal.matrix);
    }
  }
  ball(lotus, [0, .52, 0], [1.26, .22, 1.10], F.silk('#0d4856'));
  for (const j of [0, 1]) {
    const disc = group(parent, [0, .134 + j * .081, 0]);
    discs.push(disc);
    disc.rotation.x = -PI / 2;
    const r = 2.273 - .333 * j, metal = basic(j ? '#55d6cf' : '#f8bc67', .89);
    const ringGeos = [r, r - .048, r - .203].map(w => new TorusGeometry(w, .006, 3, 56));
    mesh(disc, mergeGeos(ringGeos), metal);
    const ticks = new InstancedMesh(new PlaneGeometry(.009, 1), metal, 144);
    const dummy = new Object3D();
    for (let i = 0; i < 144; i++) {
      const a = i * tau / 144, len = i % 12 ? i % 3 ? .043 : .082 : .151;
      dummy.rotation.z = -a;
      dummy.position.set(sin(a) * (r - .05 - len / 2), cos(a) * (r - .05 - len / 2), 0);
      dummy.scale.y = len;
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
    }
    disc.add(ticks);
  }
  return { lotus, discs };
}

function meridians(parent: Object3D, F: ShaderFactory) {
  const net = group(parent), nodes: XYZ[] = [], paths: XYZ[][] = [];
  const coreGeos: BufferGeometry[] = [], haloGeos: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const routes: XYZ[][] = [
      [[0, 2.423, .482], [.285, 2.515, .440], [.585, 2.495, .395], [.85, 2.30, .312],
      [.91, 1.97, .352], [.91, 1.70, .552], [.72, 1.58, .83], [.44, 1.50, 1.01], [.24, 1.44, .98]],
      [[.285, 2.515, .440], [.465, 2.32, .318], [.555, 2.20, .276], [.675, 1.95, .345], [.72, 1.58, .83]],
      [[.585, 2.495, .395], [.775, 2.57, .268], [.94, 2.33, .202], [1.04, 2.02, .152], [.91, 1.70, .552]],
      [[0, 2.423, .482], [.132, 2.648, .355], [.130, 2.905, .148], [.195, 3.08, .205],
      [.262, 3.33, .12], [.26, 3.52, .105]]
    ];
    routes.forEach((pts, i) => {
      const arr = pts.map<XYZ>(([x, y, z]) => [x * s, y, z]);
      paths.push(arr);
      coreGeos.push(tubeGeo(arr, i === 0 ? .011 : .0065, 44, 6));
      haloGeos.push(tubeGeo(arr, i === 0 ? .032 : .020, 34, 6));
      nodes.push(...arr);
    });
  }
  const coreMat = F.flow('#38fcdc', .44, 0);
  coreMat.uniforms.ink = F.shared.qi;
  mesh(net, mergeGeos(coreGeos), coreMat);
  const haloMat = F.flow('#39e8ff', .44, 0);
  haloMat.uniforms.ink = F.shared.qi;
  haloMat.uniforms.alpha!.value = .09;
  mesh(net, mergeGeos(haloGeos), haloMat);
  const stars = points(net, nodes, F.particles('#adfff9', .125));
  stars.material.uniforms.ink = F.shared.qi;
  return { net, paths };
}

function fabrics(F: ShaderFactory) {
  return {
    navy: F.silk('#12355c'), lining: F.silk('#174561'), jade: F.silk('#147871'),
    cuff: F.silk('#165a6d', 'cuff'), hair: F.silk('#0a1529', 'hair'),
    strand: F.silk('#2d4a66', 'hair'), skin: F.silk('#cfa990', 'skin'),
    gold: new MeshStandardMaterial({ color: 0xffcb78, metalness: .85, roughness: .25, emissive: 0x4a2406 }),
    silver: basic('#a8fddf', .78), glow: basic('#ffdc7a', 3.6)
  };
}

export function buildCultivator(scene: Object3D, F: ShaderFactory = createShaderFactory()) {
  const root = group(scene), body = group(root), floating = group(root);
  const m = fabrics(F);
  const torso = buildBodyAndRobes(body, m, F);
  sculptHead(body, m);
  const { lotus, discs } = pedestal(scene, F), { net, paths } = meridians(body, F);

  // Graceful floating silk celestial sashes merged into 2 draw calls (jade + gold).
  const jadeSashes: BufferGeometry[] = [], goldSashes: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (const j of [0, 1]) {
      const path = curve([
        [s * .27, 2.75, -.30], [s * .92, 2.34, -.58], [s * 1.56, 2.87 - j * .15, -.51],
        [s * (1.86 + j * .09), 2.56 - j * .17, -.19], [s * 1.54, 1.87 - j * .18, .18],
        [s * 1.85, 1.44 - j * .15, .33], [s * 2.20, 1.64 - j * .22, .05]
      ]);
      const g = surface(4, 30, (u, t) => {
        const p = path.getPointAt(t), a = t * 9 + .4, w = (u - .5) * (j ? .062 : .168) * (1 - t ** 6);
        return [p.x + s * w * sin(a), p.y + w * cos(a), p.z + w * sin(t * 12) + .018 * sin(u * PI)];
      });
      (j ? goldSashes : jadeSashes).push(g);
    }
  }
  mesh(floating, mergeGeos(jadeSashes), F.silk('#18a596', 'ribbon'));
  mesh(floating, mergeGeos(goldSashes), F.silk('#de9d46', 'ribbon'));

  const positions: Record<string, XYZ> = {
    head: [0, 3.31, .025], brow: [0, 3.405, .322], sternum: [0, 2.423, .482],
    abdomen: [0, 1.887, .72], leftPalm: [.26, 1.44, .95], rightPalm: [-.26, 1.44, .95]
  };
  const anchors: Record<string, Object3D> = {};
  for (const [name, xyz] of Object.entries(positions)) {
    anchors[name] = group(body, xyz);
    anchors[name].name = name;
  }
  function update(t: number, rank: number) {
    const silent = rank === 39, breath = sin(t * tau / 5.6);
    body.scale.y = 1 + breath * .009;
    body.position.y = -breath * .012;
    root.position.y = .024 * sin(t * tau / 7);
    torso.material.uniforms.alpha!.value = rank === 1 ? .66 : .98;
    // Keep the serene pearlescent lotus pedestal visible at Rank 39 OPM so the cultivator stays grounded.
    lotus.visible = true;
    floating.visible = !silent && rank !== 23;
    discs.forEach((d, i) => { d.visible = !silent; d.rotation.z = t * (i ? .087 : -.062); });
    net.visible = rank === 1 || rank === 12 || rank === 24 || rank === 29 || (rank >= 33 && rank < 39);
  }
  return { root, body, lotus, anchors, paths, update };
};
export function lines(p: Object3D, coords: XYZ[], c: string, opacity: number) {
  const geo = new BufferGeometry().setFromPoints(coords.map(a => v(...a)));
  return put(p, new LineSegments(geo, new LineBasicMaterial({
    color: c, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false
  })));
}
export function cellNetwork(parent: Object3D, rank: number, scope: StageScope, animate: (fn: (t: number) => void) => void, F: ShaderFactory = createShaderFactory()) {
  const gold = '#ffb74d', red = '#ff3344', ice = '#71eaff';
  const net = group(parent), vertices: XYZ[] = [], links: XYZ[] = [];
  const color = rank >= 33 ? gold : rank === 29 ? red : ice;
  const zones: [number, number, number, number, number, number][] = [
    [0, 2.06, .04, .50, .56, .36],
    [.78, 2.06, .09, .25, .46, .30],
    [.72, 1.50, .56, .26, .22, .28],
    [.76, .98, .46, .56, .26, .46]
  ];
  zones.forEach(([x, y, z, rx, ry, rz], j) => {
    for (const s of x ? [-1, 1] : [1]) {
      const count = j === 0 ? 140 : 64;
      const cloud = series(count, (i, t) => {
        const h = 2 * t - 1, a = i * 2.39996, r = Math.sqrt(1 - h * h);
        return [s * x + rx * cos(a) * r, y + h * ry, z + rz * sin(a) * r];
      });
      cloud.forEach((pt, i) => {
        vertices.push(pt);
        if (i >= 13 && i % 3 === 0) links.push(pt, cloud[i - 13]!);
      });
    }
  });
  const dots = points(net, vertices, F.particles(color, scope === 'cells' ? .125 : .078, rank === 22 ? 7 : 0));
  const web = lines(net, links, color, .095);
  const gain = rank === 12 ? .18 : scope === 'primary' ? .09 : scope === 'cells' ? 1.3 : rank <= 14 || rank === 22 ? .85 : .30;
  dots.material.uniforms.alpha!.value = gain;
  web.material.opacity = (rank === 12 ? 0 : .095) * gain;
  if (rank === 22) animate(t => {
    const phase = exp(-9 * (1 + cos(t * 2.3)));
    dots.material.uniforms.phase!.value = phase;
    web.material.opacity = gain * (.07 + .36 * phase);
  });
  if (rank === 13 || rank === 14) {
    const shellGeos = [], seedGeos = [];
    for (const [x, y, z] of [[.76, 2.16, .38], [.96, 1.02, .88], [.54, 1.62, .78], [.36, 2.38, .36]] as const) {
      for (const s of [-1, 1]) {
        const p: XYZ = [s * x, y, z];
        shellGeos.push(xf(new SphereGeometry(.092, 16, 12), p));
        if (rank === 14) seedGeos.push(xf(new IcosahedronGeometry(.064, 1), [p[0], p[1], p[2] + .025]));
        else points(net, [p], F.particles(ice, .32));
      }
    }
    mesh(net, mergeGeos(shellGeos), F.shell('#5ce8ff', 1.08));
    if (seedGeos.length) mesh(net, mergeGeos(seedGeos), basic('#db8941'));
  }
}
