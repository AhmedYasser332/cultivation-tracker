import { ACESFilmicToneMapping, CylinderGeometry, DirectionalLight, HalfFloatType, Matrix4, PMREMGenerator, PerspectiveCamera, PlaneGeometry, PointLight, Raycaster, SRGBColorSpace, Scene, SphereGeometry, TorusGeometry, UnsignedByteType, Vector2, WebGLRenderTarget, WebGLRenderer, type BufferGeometry, type Vector3, type Quaternion, type Object3D } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { v, seed, series, mesh, group, points, ring, basic, dispose, ball, tube, tubeGeo, crystal, mergeGeos, xf, buildCultivator, type XYZ } from './cultivator';
import { buildRealm, actionEnvelope, beginAction, type StageAction, type VisualState } from './cosmos';
import { SPECTRUM_HEX as spectrum, type StageDriver, type StageSceneOptions, type StageEvent } from './recipes';
import { createShaderFactory, type ShaderFactory } from './shaders';

const { sin, cos, PI } = Math, tau = PI * 2, origin: XYZ = [0, 0, 0];
const ice = '#71eaff', jade = '#50ffc4', gold = '#ffb74d', violet = '#b989ff';
const at = (a: number, r: number, z = 0): XYZ => [r * cos(a), r * sin(a), z];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const auras = ['', 'aura_jade', 'aura_ember', 'aura_rain', 'aura_filament', 'aura_lotus'];

export function effects(scene: Object3D, F: ShaderFactory = createShaderFactory()) {
  const U = F.shared;
  const groupFX = group(scene), storm = group(groupFX), bursts = group(groupFX);
  const bolts: Object3D[] = [];
  for (const s of [-1, 1]) {
    const bolt = group(storm);
    const pts = series(24, (i, t) => [s * (2.29 + .48 * (seed(i * s) - .5)), 4.95 - t * 4.31, .44 * sin(16 * t)]);
    const coreGeos = [tubeGeo(pts, .019, 64, 6)];
    const auraGeos = [tubeGeo(pts, .060, 48, 6)];
    for (const i of [6, 14, 19]) {
      const [x, y, z] = pts[i]!;
      coreGeos.push(tubeGeo([pts[i]!, [x + s * .17, y - .16, z], [x + s * .137, y - .34, z], [x + s * .33, y - .51, z]], .009, 18, 5));
    }
    mesh(bolt, mergeGeos(coreGeos), F.flow('#f0e5ff'));
    const aMat = F.flow('#862aff');
    aMat.uniforms.alpha!.value = .26;
    mesh(bolt, mergeGeos(auraGeos), aMat);
    bolts.push(bolt);
  }
  const waves = series(3, () => mesh(groupFX, new PlaneGeometry(1, 1), F.shock(ice)));
  const pillarOuter = mesh(bursts, new CylinderGeometry(.42, 1.65, 13, 36, 1, true), F.pillar('#5cf7dc'), [0, 4.2, 0]);
  const pillarInner = mesh(bursts, new CylinderGeometry(.16, .58, 13, 28, 1, true), F.pillar('#ffe094'), [0, 4.2, 0]);
  const waterShockA = mesh(bursts, new PlaneGeometry(1, 1), F.shock(gold), [0, -1.65, 0]);
  waterShockA.rotation.x = -PI / 2;
  const waterShockB = mesh(bursts, new PlaneGeometry(1, 1), F.shock(jade), [0, -1.62, 0]);
  waterShockB.rotation.x = -PI / 2;
  const shells = series(2, i => ball(bursts, origin, 1, F.shell(i ? gold : jade, 1.35)));
  const vortex = points(bursts, series(1050, i => [cos(i) * 2.9, (seed(i) - .5) * 3.9, sin(i) * 2.9]), F.particles(jade, .145, 2));
  const explosion = points(bursts, series(1600, i => [cos(i) * 2.8, (seed(i) - .5) * 4.5, sin(i) * 2.8]), F.particles(gold, .195, 3));
  const claim = points(bursts, series(260, i => [cos(i) * 1.95, -1.92, sin(i) * 1.95]), F.particles(gold, .175, 4));
  const facets = series(16, i => crystal(bursts, origin, [.082, .24, .078], basic(i % 2 ? gold : spectrum[i % 8]!, 1.6)));
  const arc = tube(bursts, [[-1.81, -1.64, 0], [-1.671, .57, .37], [-.921, .99, .672], [0, 0, 0]], .034, F.flow(gold, 1));
  const pill = ball(bursts, origin, .078, basic(gold, 4.5));
  const rings = series(2, i => ring(bursts, origin, 1, .018, F.flow(i ? jade : gold), PI / 2));
  let taps: { point: Vector3; q: Quaternion; t: number }[] = [], aura = group(groupFX);
  function equip(n: number, r: number) {
    dispose(aura);
    aura = group(groupFX);
    const alpha = r === 39 ? .045 : .21;
    if (r === 39 && n) ball(aura, [0, 2.148, 0], [1.54, 1.967, .61], F.shell(gold, alpha));
    else if (n === 1 || n === 4) {
      const geos = [];
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        geos.push(tubeGeo(series(38, (_, t) => [s * (n === 1 ? 1.478 : 2.18) + .23 * sin(t * 8 + i),
        .733 + t * (n === 1 ? 1.84 : 3.2), .671 * cos(8 * t + i)]), .012, 38, 5));
      }
      const mat = F.flow(n === 1 ? jade : violet, .32);
      mat.uniforms.alpha!.value = alpha;
      mesh(aura, mergeGeos(geos), mat);
    } else if (n === 2 || n === 3) {
      const mat = F.particles(n === 2 ? '#ff6e28' : '#dbebff', .115, n === 2 ? 1 : 5);
      mat.uniforms.alpha!.value = alpha;
      points(aura, series(125, i => n === 2 ? [cos(i) * 1.91, .295, sin(i) * 1.91] : [6 * seed(i) - 3, 4.5, -1.74]), mat);
    }
  }
  function tap(point: Vector3, q: Quaternion, t: number) {
    taps.push({ point, q, t });
    taps = taps.slice(-3);
    U.ripple.value.copy(point);
    U.elapsed.value = 0;
  }
  function update(t: number, state: VisualState, action: StageAction | null, age: number) {
    const quiet = state.rank === 39;
    storm.visible = state.storm && !quiet;
    bolts.forEach((obj, i) => obj.visible = Math.floor(t / 2.71) % 2 === i && t % 2.71 < .31 && sin(t * 66) < .626);
    waves.forEach((w, i) => {
      const tap = taps[i], u = tap ? (t - tap.t) / .65 : 1;
      w.visible = u < 1;
      if (!tap || !w.visible) return;
      w.position.copy(tap.point);
      w.quaternion.copy(tap.q);
      w.scale.setScalar(.12 + 2.23 * (1 - (1 - u) ** 3));
      w.material.uniforms.alpha!.value = (1 - u) ** 2;
    });
    U.elapsed.value = t - (taps.at(-1)?.t ?? -1);
    aura.visible = !action;
    bursts.visible = !!action;
    if (!action) return;
    const coreY = state.rank === 1 ? 2.423 : 1.887;
    bursts.position.set(0, coreY, .72);
    const { u, kind, release } = actionEnvelope(action, age);
    bursts.children.forEach(obj => obj.visible = false);
    function emit(obj: typeof vortex, phase: number, gain: number) {
      obj.visible = true;
      obj.material.uniforms.phase!.value = phase;
      obj.material.uniforms.alpha!.value = gain;
    }
    if (kind === 'breakthrough') {
      if (age < .65) {
        emit(vortex, age / .65, 1.25);
        pillarInner.visible = true;
        pillarInner.position.set(0, 3.6 - coreY, -.72);
        pillarInner.scale.set(.25 + .4 * (age / .65), 1, .25 + .4 * (age / .65));
        pillarInner.material.uniforms.alpha!.value = (age / .65) * .55;
      } else {
        const burstCurve = Math.sin(Math.min(1, release) * PI) ** .55;
        emit(explosion, release, 1.35 * (1 - release * .85));
        pillarOuter.visible = pillarInner.visible = true;
        pillarOuter.position.set(0, 3.9 - coreY, -.72);
        pillarInner.position.set(0, 3.9 - coreY, -.72);
        const pScale = .85 + 1.35 * release;
        pillarOuter.scale.set(pScale, 1, pScale);
        pillarInner.scale.set(.75 + .55 * (1 - release), 1, .75 + .55 * (1 - release));
        pillarOuter.material.uniforms.alpha!.value = .92 * (1 - release) ** 1.2;
        pillarInner.material.uniforms.alpha!.value = 1.15 * (1 - release) ** 1.35;
        [waterShockA, waterShockB].forEach((ws, idx) => {
          const wPhase = clamp((release - idx * .09) * 1.18);
          ws.visible = wPhase > 0 && wPhase < 1;
          ws.position.set(0, .18 - coreY, -.72);
          ws.scale.setScalar(.8 + wPhase * 8.8);
          ws.material.uniforms.alpha!.value = 1.1 * (1 - wPhase) ** 1.4;
        });
        shells.forEach((o, i) => {
          o.visible = true;
          o.scale.setScalar(.18 + release * (4.2 - i * .9));
          o.material.uniforms.alpha!.value = 1.25 * burstCurve * (1 - release);
        });
      }
    }
    if (kind === 'deed' || kind === 'equip' || kind === 'scope') {
      const wave = kind === 'deed' ? waterShockA : waterShockB;
      wave.visible = true;
      wave.position.y = .21 - coreY;
      wave.scale.setScalar(1 + 5 * u);
      wave.material.uniforms.alpha!.value = 1 - u;
      if (kind === 'deed') emit(claim, u, sin(u * PI));
      if (kind === 'equip') aura.visible = true;
    }
    if (kind === 'claim') emit(claim, u, 1.2 * sin(PI * u));
    if (kind === 'refine') facets.forEach((o, i) => {
      const a = i * tau / 16 + u * 4;
      o.visible = true;
      o.position.set(...at(a, 2 * (1 - u) + .46, -1.04 + .51 * cos(a * 3)));
      o.rotation.z = a;
      o.scale.y = .38 * sin(PI * u);
    });
    if (kind === 'upgrade') {
      arc.visible = true;
      arc.geometry.setDrawRange(0, Math.floor(clamp(u * 2) * arc.geometry.index!.count));
      rings.forEach((o, i) => {
        const p = clamp((u - .20 - i * .15) * 1.6);
        o.visible = p > 0;
        o.scale.setScalar(.12 + p * 3.1);
        o.material.uniforms.alpha!.value = 1.15 * (1 - p);
      });
    }
    if (kind === 'pill') {
      pill.visible = true;
      const dy = state.rank === 1 ? -.951 : -.416;
      pill.position.set(-.28 * (1 - u) - .371 * sin(PI * u), dy * (1 - u), .354 * (1 - u));
      pill.scale.setScalar(.078 * (1 - u ** 4));
    }
  }
  return { tap, update, equip };
};

export function mountCultivatorStage(container: HTMLElement, options: StageSceneOptions): StageDriver {
  const cleanup: Array<() => void> = [];
  let disposed = false, raf = 0;
  function destroy() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    for (const release of cleanup.reverse()) {
      try { release(); } catch { /* continue releasing independent GPU resources */ }
    }
  }
  function fail(error: unknown) {
    if (disposed) return;
    destroy();
    options.onFailure?.(error);
  }
  function own<A extends { dispose(): void }>(item: A) {
    cleanup.push(() => item.dispose());
    return item;
  }
  try {
    return init();
  } catch (error) {
    destroy();
    throw error;
  }
  function init(): StageDriver {
    const F = createShaderFactory();
    const U = F.shared;
    const controller = new AbortController(), { signal } = controller;
    const canvas = options.canvas ?? document.createElement('canvas');
    if (!options.canvas) {
      canvas.className = 'absolute inset-0 size-full';
      container.appendChild(canvas);
      cleanup.push(() => canvas.remove());
    }
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      if (disposed) return;
      destroy();
      if (options.onContextLost) options.onContextLost(e);
      else options.onFailure?.(e);
    }, { signal });
    cleanup.push(() => controller.abort());
    const state: VisualState = {
      rank: options.rank, scope: options.scope, level: options.level ?? 0,
      potential: options.potential ?? 0, storm: !!options.storm, aura: Math.max(0, auras.indexOf(options.equippedAura ?? ''))
    };
    let action: StageAction | null = null, paused = false, orbit = false;
    U.elapsed.value = 5;
    U.power.value = 0;
    const context = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!context) throw new Error('WebGL2 unavailable');
    const renderer = own(new WebGLRenderer({ canvas, context, alpha: false, preserveDrawingBuffer: true }));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = .96;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.info.autoReset = false;
    let shaderError = false;
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      shaderError = true;
      console.error(gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
    };
    const scene = new Scene(), camera = new PerspectiveCamera(34, 1, .075, 100);
    cleanup.push(() => dispose(scene));
    const pmrem = own(new PMREMGenerator(renderer)), room = own(new RoomEnvironment());
    const env = own(pmrem.fromScene(room, .027));
    scene.environment = env.texture;
    scene.environmentIntensity = 1.32;

    mesh(scene, new SphereGeometry(49, 24, 16), F.sky());
    const mirror = own(new WebGLRenderTarget(256, 128));
    const reflected = camera.clone(), transform = new Matrix4();
    const floor = mesh(scene, new PlaneGeometry(78, 78), F.floor(mirror.texture, transform));
    floor.rotation.x = -Math.PI / 2;
    const rig = group(scene);
    const stars = points(rig, series(850, i => [13 * Math.cos(i), 14 * seed(i) - 3, 13 * Math.sin(i)]), F.particles('#bcddff', .102));
    const wisps = points(rig, series(261, i => [Math.cos(i) * (1.23 + 2 * seed(i)), .35, Math.sin(i) * 1.57]), F.particles('#8dffe1', .067, 1));
    const shafts = group(rig);
    const coolShafts: BufferGeometry[] = [], goldShafts: BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const g = xf(new CylinderGeometry(.19, .731, 7, 28, 1, true), [(i - 3.5) * .841, 3.21, -1.99 - .4 * seed(i)], [0, 0, .32]);
      (i % 3 ? coolShafts : goldShafts).push(g);
    }
    mesh(shafts, mergeGeos(coolShafts), F.shaft('#55a6cc'));
    mesh(shafts, mergeGeos(goldShafts), F.shaft('#ffcd82'));
    const dial = group(rig, [0, 2.234, -1.381]);
    for (let j = 0; j < 2; j++) {
      const g = group(dial);
      const d = 2.086 + j * .174;
      const mat = basic(j ? '#986e43' : '#41777b');
      mesh(g, mergeGeos([new TorusGeometry(d, .006, 3, 56), new TorusGeometry(d - .047, .004, 3, 56)]), mat);
      const ticks = series(144, i => {
        const a = i * Math.PI / 72, len = i % 12 ? .043 : .153;
        return [Math.cos(a) * (d - .073 - len), Math.sin(a) * (d - .073 - len), 0];
      });
      points(g, ticks, F.particles(j ? '#ffcd85' : '#96d4fc', .059));
    }
    function directional(c: number, p: number, xyz: XYZ) {
      const light = new DirectionalLight(c, p);
      light.position.set(...xyz);
      scene.add(light);
      return light;
    }
    directional(0xffdfad, 2.35, [-4, 6, 5]);
    directional(0x82c3ff, 1.26, [4, 3, 2]);
    const rim = directional(0x6cffe5, 3, [0, 5, -3]);
    const core = new PointLight(0x57ffeb, .44, 2.48);
    scene.add(core);
    const figure = buildCultivator(scene, F), pool = effects(scene, F);
    let realm = buildRealm(figure, state, F);
    // Compress toward the sternum without shifting the subject away from the body.
    function morph(layer: typeof realm, amount: number) {
      const scale = 1 - .32 * amount;
      layer.root.scale.setScalar(scale);
      layer.root.position.y = 2.423 * (1 - scale);
      layer.root.position.z = .493 * (1 - scale);
    }
    const hdr = !!context.getExtension('EXT_color_buffer_float');
    const target = new WebGLRenderTarget(1, 1, { type: hdr ? HalfFloatType : UnsignedByteType });
    const composer = own(new EffectComposer(renderer, target));
    const bloom = own(new UnrealBloomPass(new Vector2(1, 1), .23, .22, .756));
    // Bound additive overdraw before the first bloom downsample on Intel D3D11.
    const sanitize = own(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: F.guards + `varying vec2 st;
    void main(){ st=uv; gl_Position=safeClip(projectionMatrix*modelViewMatrix*vec4(position,1.)); }`,
      fragmentShader: F.guards + `varying vec2 st; uniform sampler2D tDiffuse;
    void main(){ gl_FragColor=vec4(safeRgb(texture2D(tDiffuse,st).rgb),1.); }`
    }));
    composer.addPass(own(new RenderPass(scene, camera)));
    composer.addPass(sanitize);
    composer.addPass(bloom);
    composer.addPass(own(new OutputPass()));
    const controls = own(new OrbitControls(camera, canvas));
    controls.enablePan = false;
    controls.minPolarAngle = .51;
    controls.maxPolarAngle = Math.PI * .526;
    controls.dampingFactor = .085;
    const center = v(0, 2.21, 0), before = v();
    let distance = 8, quality = 'medium', yaw = 0, pitch = 0, px = 0, py = 0, ceiling = 2;
    let last = 0, t = .57, frames = 0, measure = 0, dirty = true;
    function wake() {
      dirty = true;
      if (!disposed && !raf && !document.hidden && !paused) raf = requestAnimationFrame(frame);
    }
    function reset() {
      yaw = pitch = px = py = 0;
      controls.enabled = orbit;
      controls.enableDamping = false;
      controls.update();
      controls.target.copy(center);
      camera.position.set(0, center.y + distance * .067, distance);
      camera.lookAt(center);
      controls.update();
      canvas.style.touchAction = orbit ? 'none' : 'pan-y';
      wake();
    }
    function resize() {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      quality = ceiling === 0 ? 'low' : ceiling === 1 || w < 660 ? 'medium' : 'high';
      const ratio = Math.min(devicePixelRatio, quality === 'high' ? 1.65 : quality === 'medium' ? 1.25 : 1,
        Math.sqrt((quality === 'high' ? 2000000 : quality === 'medium' ? 650000 : 350000) / (w * h)));
      const rw = Math.max(1, Math.floor(w * ratio)), rh = Math.max(1, Math.floor(h * ratio));
      renderer.setSize(rw, rh, false);
      composer.setSize(rw, rh);
      bloom.enabled = hdr && quality !== 'low';
      mirror.setSize(Math.max(1, Math.floor(rw * .32)), Math.max(1, Math.floor(rh * .32)));
      U.viewport.value = rh;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      distance = Math.max(9.52, 8.89 / camera.aspect);
      controls.minDistance = 3.42;
      controls.maxDistance = Math.max(15, distance * 1.52);
      stars.geometry.setDrawRange(0, quality === 'low' ? 200 : 850);
      reset();
    }
    function update(next: StageSceneOptions) {
      if (disposed) return;
      options = next;
      const aura = Math.max(0, auras.indexOf(next.equippedAura ?? ''));
      state.storm = !!next.storm;
      if (action?.toRank && t - action.start < .65 && next.rank === action.toRank && state.rank === action.fromRank) return;
      const changed = state.rank !== next.rank || state.scope !== next.scope ||
        state.level !== (next.level ?? 0) || state.potential !== (next.potential ?? 0);
      if (changed) {
        dispose(realm.root);
        Object.assign(state, { rank: next.rank, scope: next.scope, level: next.level ?? 0, potential: next.potential ?? 0 });
        realm = buildRealm(figure, state, F);
        next.onRank?.(next.rank);
      }
      if (changed || state.aura !== aura) pool.equip(aura, next.rank);
      state.aura = aura;
      if (changed) wake();
    }
    const observer = new ResizeObserver(() => { try { resize(); } catch (e) { fail(e); } });
    observer.observe(container);
    cleanup.push(() => observer.disconnect());
    const ray = new Raycaster(), pointer = new Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    function locate(e: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      pointer.set((e.clientX - box.left) * 2 / box.width - 1, 1 - (e.clientY - box.top) * 2 / box.height);
    }
    canvas.addEventListener('pointermove', e => {
      locate(e);
      if (!orbit) { px = pointer.x; py = pointer.y; }
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 8) down = null;
    }, { signal });
    canvas.addEventListener('pointerleave', () => { px = py = 0; down = null; }, { signal });
    canvas.addEventListener('pointercancel', () => { down = null; }, { signal });
    canvas.addEventListener('pointerdown', e => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; }, { signal });
    canvas.addEventListener('pointerup', e => {
      if (!down || e.timeStamp - down.t > 300) return;
      down = null;
      locate(e);
      ray.setFromCamera(pointer, camera);
      const objects = realm.barrier ? [realm.barrier] : [figure.root, floor];
      const hit = ray.intersectObjects(objects, true)[0];
      const p = hit && hit.distance < distance + 3 ? hit.point : ray.ray.at(camera.position.distanceTo(center), v());
      pool.tap(p, camera.quaternion.clone(), t);
      wake();
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; }
      else wake();
    }, { signal });
    function reflect() {
      reflected.copy(camera);
      reflected.position.y *= -1;
      reflected.up.set(0, -1, 0);
      reflected.lookAt(center.x, -center.y, center.z);
      reflected.updateMatrixWorld();
      transform.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
      // Skip distant sky particles & decorative rings in reflection pass to keep draw calls lean.
      const prevRig = rig.visible;
      floor.visible = false;
      rig.visible = false;
      renderer.setRenderTarget(mirror);
      renderer.render(scene, reflected);
      renderer.setRenderTarget(null);
      rig.visible = prevRig;
      floor.visible = true;
    }

    function frame(now: number) {
      raf = 0;
      if (disposed || document.hidden || paused) return;
      try {
        const delta = last ? (now - last) * .001 : 0, dt = Math.min(1 / 30, delta);
        last = now;
        t += Math.min(.12, delta);
        U.time.value = t;
        const age = action ? t - action.start : 0;
        if (action?.toRank && age >= .65 && state.rank !== action.toRank) update({ ...options, rank: action.toRank });
        if (action && age >= action.duration) action = null;
        const cinema = action?.kind === 'breakthrough';
        const { inhale, settle, surge, power } = action ? actionEnvelope(action, age) : { inhale: 0, settle: 0, surge: 0, power: 0 };
        const r = state.rank, silent = r === 39;
        U.power.value = power;
        U.storm.value = Number(state.storm && !silent);
        rim.color.set(U.storm.value ? '#ff457f' : silent ? '#fff4d8' : r >= 33 ? '#ffdb91' : '#6cffe5');
        core.color.set(silent ? '#fff2cc' : U.qi.value);
        core.intensity = silent ? .24 : .38 + power * 2.3;
        core.position.set(0, r === 1 ? 2.423 : 1.887, .88);
        bloom.strength = (silent ? .15 : r === 31 ? .15 : .25) + surge * 1.12;
        rig.visible = !silent;
        if (silent) U.time.value = t * .18;
        wisps.visible = r !== 31 && !paused;
        shafts.visible = quality !== 'low';
        dial.visible = r !== 5 && r !== 16 && r !== 19;
        dial.children.forEach((g, i) => g.rotation.z = t * (i ? .032 : -.048));
        floor.visible = true;
        floor.material.uniforms.caustic!.value = state.aura === 5 && !action ? .16 : 0;
        figure.update(silent ? t * .2 : t, r);
        realm.update(t);
        pool.update(t, state, action, age);
        const release = clamp((age - .65) / .9);
        morph(realm, cinema ? (age < .65 ? .65 * inhale : 1 - release) : 0);
        figure.root.scale.setScalar(1 + surge * .048);
        controls.enableDamping = orbit && !paused;
        if (orbit) controls.update();
        else {
          const damp = 1 - Math.exp(-9 * dt);
          yaw += ((paused ? 0 : px * .1396) - yaw) * damp;
          pitch += ((paused ? 0 : py * .0698) - pitch) * damp;
          const lift = silent ? 0 : .046 * Math.sin(t * .87);
          camera.position.set(distance * Math.sin(yaw), center.y + distance * (.067 + pitch) + lift, distance * Math.cos(yaw));
          camera.lookAt(center);
        }
        before.copy(camera.position);
        if (cinema) {
          camera.position.lerp(center, .18 * inhale * (1 - settle));
          camera.position.x += surge * .042 * Math.sin(age * 120);
          camera.position.y += surge * .038 * Math.cos(age * 109);
        }
        renderer.info.reset();
        if (dirty || (quality === 'high' ? frames % 2 === 0 : frames % 6 === 0)) reflect();
        dirty = false;
        composer.render(dt);
        camera.position.copy(before);
        if (shaderError) throw new Error('Shader compilation failed');
        frames++;
        if (!measure) measure = now;
        if (now - measure >= 1600) {
          if (frames * 1000 / (now - measure) < 25 && quality !== 'low') {
            ceiling = quality === 'high' ? 1 : 0;
            resize();
          }
          frames = 0;
          measure = now;
        }
        if (!raf && !disposed && !paused) raf = requestAnimationFrame(frame);
      } catch (error) { fail(error); }
    }
    function pause(value: boolean) {
      paused = value;
      if (value) { cancelAnimationFrame(raf); raf = last = measure = frames = 0; }
      else if (!raf) wake();
    }
    function react(event: StageEvent) {
      if (event.kind === 'tap') pool.tap(figure.anchors.sternum!.getWorldPosition(v()), camera.quaternion.clone(), t);
      else {
        if (event.kind === 'breakthrough' && event.fromRank && event.toRank) update({ ...options, rank: event.fromRank });
        action = beginAction(event, t);
      }
      wake();
    }
    resize();
    pool.equip(state.aura, state.rank);
    return { update, pause, react, reset, resize, dispose: destroy, setOrbit(value) { orbit = value; reset(); } };
  }
}
