'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MotionMode } from '@/client/types/bootstrap';
import { isReducedMotionActive, subscribeSystemMotionChange } from '@/client/lib/motion';
import { getRealmStageRecipe, type StageDriver, type StageSceneOptions, type StageActionKind } from './stage/recipes';
import { consumeWorldEvent, getLatestUnseenWorldEvent } from '@/client/store/stage-events';
import type { InnerWorldLandmarksMap } from '@/domain/types';
import { StageOverlayControls } from './StageOverlayControls';
import { figure } from './StageFigure';
import { clamp, renderScene, type Reaction, type Ripple } from './inner-world-stage-fx';

export interface InnerWorldActionEvent {
  key: number;
  kind: StageActionKind;
  atMs?: number;
  accentHex?: string;
}

export interface InnerWorld3DStageProps {
  rank: number;
  currentRank?: number;
  onPreviewRankChange?: (nextRank: number | null) => void;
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
  onScopeChange?: (scope: 'total' | 'primary' | 'cells') => void;
  upgradePulseKey?: number;
  actionEvent?: InnerWorldActionEvent | null;
  promoted?: boolean;
  equippedAura?: string | null;
  staticFallback?: boolean;
  paused?: boolean;
  motionMode?: MotionMode;
  mode?: 'sanctum' | 'breakthrough';
  fromRank?: number;
  breakthroughKey?: number;
}

type Stage = InnerWorld3DStageProps;
function mountScene(host: HTMLDivElement, setDisplayRank: (rank: number) => void,
  lastHandledEventKey: { current: number | undefined }) {
  const back = host.querySelector('canvas')!.getContext('2d');
  const front = host.querySelector<HTMLCanvasElement>('canvas:last-child')!.getContext('2d');
  if (!back || !front) return;
  const rig = host.querySelector('div')!;
  let body = rig.querySelector<SVGGElement>('[data-cultivator]');
  const isStill = (s: Stage | undefined) => isReducedMotionActive(s?.motionMode ?? 'system');
  let stage: Stage | undefined;
  let spins: SVGGElement[] = [], shimmer: SVGGElement | null = null;
  let width = 0, height = 0, scale = 1, fit = 1;
  const fitStage = (w: number, h: number) => Math.min(w / 480, h / 472) || 1;
  // Only visible, unpaused time advances the animation and the morph.
  let visible = false, frame = 0, last = 0, time = 0;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  let action: Reaction | undefined;
  let breakthroughStartTime = -Infinity;
  let shown: number | undefined;
  const ripples: Ripple[] = [];

  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    targetX = targetY = 0;
  }

  function syncRank(s: Stage) {
    if (s.mode !== 'breakthrough') return s.rank;
    const rank = time - breakthroughStartTime < .7 ? s.fromRank ?? s.rank : s.rank;
    if (rank !== shown) {
      shown = rank;
      setDisplayRank(rank);
    }
    return rank;
  }

  function draw(now: number) {
    frame = 0;
    if (!stage || stage.paused || document.hidden || !visible || !width || !height || !front || !back) return;
    const still = isStill(stage);
    const dt = still || !last ? 0 : Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = still ? 0 : now;
    time += dt;
    const t = still ? 1 : time;
    const ease = 1 - Math.exp(-5 * dt);
    x = still ? 0 : x + (targetX - x) * ease;
    y = still ? 0 : y + (targetY - y) * ease;
    while (ripples.length && time - ripples[0]!.start >= .85) ripples.shift();
    if (action && time - action.start >= 1.8) action = undefined;
    const rank = syncRank(stage);
    const { lift, yaw } = renderScene(back, front, rank === stage.rank ? stage : { ...stage, rank }, {
      width, height, scale, fit, x, y, t, cinematicAge: time - breakthroughStartTime, action, ripples,
    });
    rig.style.transform = `rotateX(${-y * .08}rad) rotateY(${yaw * .72}rad)`;
    body?.setAttribute('transform', `translate(0 ${-lift})`);
    for (const g of spins) g.setAttribute('transform', `rotate(${t * Number(g.dataset.spin)})`);
    shimmer?.setAttribute('opacity', String(.82 + .18 * Math.cos(t * 2)));
    if (!still) frame = requestAnimationFrame(draw);
  }

  function resize(force = false) {
    if (!stage || stage.paused || !visible || document.hidden) return;
    const w = host.clientWidth, h = host.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const nextFit = fitStage(w, h);
    if (!force && width === w / nextFit && height === h / nextFit && scale === nextFit * dpr) return;
    fit = nextFit;
    width = w / fit;
    height = h / fit;
    scale = fit * dpr;
    for (const c of [back!, front!]) {
      if (c.canvas.width !== Math.round(w * dpr)) c.canvas.width = Math.round(w * dpr);
      if (c.canvas.height !== Math.round(h * dpr)) c.canvas.height = Math.round(h * dpr);
    }
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  function refresh() {
    if (!stage || stage.paused) return;
    if (isStill(stage)) {
      breakthroughStartTime = -Infinity;
      action = undefined;
      ripples.length = 0;
      syncRank(stage);
    }
    if (!visible || document.hidden) stop();
    else resize(true);
  }

  function move(e: PointerEvent) {
    if (stage?.paused || !visible || document.hidden || isStill(stage)) return;
    const rect = host.getBoundingClientRect();
    targetX = clamp((e.clientX - rect.left) / rect.width) * 2 - 1;
    targetY = clamp((e.clientY - rect.top) / rect.height) * 2 - 1;
  }
  function center() { targetX = targetY = 0; }
  function tap(e: MouseEvent) {
    if (stage?.paused || !visible || document.hidden || isStill(stage)) return;
    const rect = host.getBoundingClientRect();
    // Preserve fractional CSS pixels and any scale applied by the modal.
    const fit = fitStage(rect.width, rect.height);
    ripples.push({
      x: (e.clientX - rect.left - rect.width / 2) / fit,
      y: (e.clientY - rect.top - rect.height / 2) / fit,
      start: time,
    });
    if (ripples.length > 3) ripples.shift();
  }

  const onResize = () => resize();
  const size = new ResizeObserver(onResize);
  size.observe(host);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', center);
  host.addEventListener('click', tap);
  const stopMotionWatch = subscribeSystemMotionChange(refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', onResize);
  return {
    bindSvg() {
      body = rig.querySelector<SVGGElement>('[data-cultivator]');
      spins = Array.from(rig.querySelectorAll<SVGGElement>('[data-spin]'));
      shimmer = rig.querySelector('[data-shimmer]');
    },
    update(next: Stage) {
      const prev = stage;
      const prevStill = prev ? isStill(prev) : false;
      stage = next;
      const still = isStill(next);
      const cinematic = next.mode === 'breakthrough';
      if (!prev || cinematic !== (prev.mode === 'breakthrough') ||
        (cinematic && prev.breakthroughKey !== next.breakthroughKey) ||
        still !== prevStill) {
        last = 0;
        if (!prev || cinematic !== (prev.mode === 'breakthrough') ||
          (cinematic && prev.breakthroughKey !== next.breakthroughKey)) {
          breakthroughStartTime = cinematic && !still ? time : -Infinity;
          action = undefined;
          ripples.length = 0;
        }
      }
      const event = next.actionEvent;
      if (event && event.key !== lastHandledEventKey.current) {
        lastHandledEventKey.current = event.key;
        if (!cinematic || event.kind !== 'breakthrough') action = { ...event, start: time };
      } else if (prev && (next.upgradePulseKey ?? 0) > (prev.upgradePulseKey ?? 0)) {
        action = { kind: 'upgrade', start: time };
      }
      if (still) breakthroughStartTime = -Infinity;
      syncRank(next);
      if (next.paused) {
        stop();
        visible = false;
        return;
      }
      visible = true;
      if (still || (!frame && visible)) refresh();
    },
    dispose() {
      stage = undefined;
      stop();
      lastHandledEventKey.current = undefined;
      size.disconnect();
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', center);
      host.removeEventListener('click', tap);
      stopMotionWatch();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('resize', onResize);
    },
  };
}

export function InnerWorld3DStage(props: Stage) {
  const host = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const driver = useRef<StageDriver | null>(null);
  const latest = useRef(props);
  const sync = useRef<() => void>(() => {});
  const [stageMode, setStageMode] = useState<'loading' | 'webgl' | 'fallback'>(() =>
    props.staticFallback || props.motionMode === 'reduced' ? 'fallback' : 'loading');
  const gpu = stageMode === 'webgl';
  const [orbit, setOrbit] = useState(false);
  const [shown, setShown] = useState(props.fromRank ?? props.rank);
  const cinematic = props.mode === 'breakthrough';
  const rank = cinematic ? shown : props.rank;
  const { noteAr } = getRealmStageRecipe(rank);
  const id = useId();

  useLayoutEffect(() => { latest.current = props; sync.current(); }, [props, stageMode]);
  useEffect(() => {
    const view = host.current!, layer = fallback.current!;
    const canvasController = new AbortController();
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 size-full opacity-0 transition-opacity duration-200';
    let context: WebGL2RenderingContext | null = null;
    let alive = true, visible = false, loading = false, failed = false, contextLost = false;
    let previous: Stage | undefined, handled: number | undefined;
    let renderer: ReturnType<typeof mountScene>;
    const allowed = () => !latest.current.staticFallback && !isReducedMotionActive(latest.current.motionMode ?? 'system');
    const options = (s: Stage): StageSceneOptions => ({
      canvas, rank: s.rank, scope: s.scope, level: s.fledglingColorLevel, potential: s.immortalPotentialTier,
      storm: s.tribulationActive, equippedAura: s.equippedAura,
      onFailure: fail, onContextLost: handleContextLost, onRank: setShown,
    });
    function release(nextMode: 'loading' | 'fallback' = 'fallback', keepCanvas = false) {
      driver.current?.dispose();
      driver.current = null;
      canvas.classList.add('opacity-0');
      canvas.classList.remove('opacity-100');
      canvas.classList.add('pointer-events-none');
      if (!keepCanvas) canvas.remove();
      previous = undefined;
      if (alive) { setStageMode(nextMode); setOrbit(false); }
    }
    function handleContextLost() {
      if (!alive || contextLost) return;
      contextLost = true;
      release('fallback', true);
      refresh();
    }
    function handleContextRestored() {
      if (!alive) return;
      contextLost = false;
      failed = false;
      refresh();
    }
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      handleContextLost();
    }, { signal: canvasController.signal });
    canvas.addEventListener('webglcontextrestored', handleContextRestored, { signal: canvasController.signal });
    function fail() {
      if (!alive) return;
      failed = true;
      release('fallback');
      refresh();
    }
    const active = () => visible && !document.hidden && (!latest.current.paused || latest.current.promoted);
    async function load() {
      loading = true;
      try {
        context = canvas.getContext('webgl2', { alpha:false, antialias:false, preserveDrawingBuffer:true,
          powerPreference:'high-performance' });
        if (!context || context.isContextLost()) {
          if (context?.isContextLost()) { handleContextLost(); return; }
          return fail();
        }
        const { mountCultivatorStage } = await import('./stage/scene');
        if (!alive || !active() || !allowed() || failed || contextLost) return;
        if (!canvas.isConnected) view.appendChild(canvas);
        canvas.classList.remove('pointer-events-none');
        driver.current = mountCultivatorStage(view, options(latest.current));
        previous = undefined;
        setStageMode('webgl');
        requestAnimationFrame(() => {
          if (!alive || !driver.current) return;
          canvas.classList.remove('opacity-0');
          canvas.classList.add('opacity-100');
        });
        refresh();
      } catch { fail(); }
      finally { loading = false; }
    }
    function refresh() {
      if (!alive) return;
      const s = latest.current;
      const canUseWebgl = allowed() && !failed && !contextLost;
      if (!canUseWebgl && driver.current) release('fallback');
      const d = driver.current;
      const running = active();
      d?.pause(!running);
      if (!d && running && canUseWebgl && !loading) {
        setStageMode('loading');
        void load();
      }
      if (d) {
        renderer?.dispose();
        renderer = undefined;
        if (!running) return;
      } else if (!canUseWebgl) {
        setStageMode('fallback');
        if (layer.clientWidth > 0 && layer.clientHeight > 0) {
          renderer ??= mountScene(layer, setShown, { current: undefined });
        }
      } else {
        renderer?.dispose();
        renderer = undefined;
      }
      const ready = running && (Boolean(d) || !canUseWebgl);
      const rawPending = getLatestUnseenWorldEvent();
      if (s.mode === 'breakthrough' && rawPending?.kind === 'breakthrough') {
        consumeWorldEvent(rawPending.key);
      }
      const pending = s.mode === 'breakthrough' ? null : rawPending;
      const local = s.actionEvent;
      const event = pending ?? (local && !('titleAr' in local) ? local : null);
      const fresh = ready && event && event.key !== handled ? event : null;
      if (fresh) {
        handled = fresh.key;
        if (pending?.key === fresh.key) consumeWorldEvent(fresh.key);
      }
      if (d) {
        const startBreakthrough = s.mode === 'breakthrough' && (!previous || previous.breakthroughKey !== s.breakthroughKey ||
          previous.mode !== s.mode);
        if (startBreakthrough) {
          // Fire breakthrough transition BEFORE update so scene.ts avoids triple-rebuilding geometry!
          d.react({ kind:'breakthrough', key:s.breakthroughKey ?? 0, fromRank:s.fromRank, toRank:s.rank, atMs:Date.now() });
        }
        if (previous !== s) {
          try { d.update(options(s)); } catch { return fail(); }
        }
        if (!startBreakthrough && fresh) {
          d.react({ ...fresh, atMs:fresh.atMs ?? Date.now(), fromRank:undefined, toRank:undefined });
        } else if (!startBreakthrough && previous && (s.upgradePulseKey ?? 0) > (previous.upgradePulseKey ?? 0)) {
          d.react({ kind:'upgrade', key:s.upgradePulseKey!, atMs:Date.now() });
        }
      } else {
        renderer?.bindSvg();
        renderer?.update({ ...s, paused:!running, actionEvent:fresh, motionMode:s.staticFallback ? 'reduced' : s.motionMode });
      }
      previous = s;
    }
    const observer = new IntersectionObserver(entries => {
      visible = !!entries.at(-1)?.isIntersecting;
      refresh();
    });
    observer.observe(view);
    sync.current = refresh;
    document.addEventListener('visibilitychange', refresh);
    const stopMotionWatch = subscribeSystemMotionChange(refresh);
    return () => {
      alive = false;
      canvasController.abort();
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      stopMotionWatch();
      renderer?.dispose();
      release();
      if (context && !context.isContextLost()) {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      }
    };
  }, []);

  return (
    <section dir="rtl" lang="ar" aria-label="العالم الداخلي" data-realm-tier={props.realmTier}
      className={`@container isolate min-w-0 overflow-hidden bg-[#06122a] text-sky-50 not-italic tabular-nums ${props.promoted ? 'fixed inset-0 z-50 flex flex-col justify-center border-0' : 'relative rounded-2xl border border-cyan-100/20'}`}
      style={{ letterSpacing: 0 }}>
      {!cinematic && !props.promoted && <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 text-sm">
        <h3 className="text-lg font-bold">{props.realmNameAr} <bdi dir="ltr">#{rank}/39</bdi></h3>
        <span className={props.weatherTone === 'danger' ? 'text-rose-300' : 'text-amber-200'}>
          {props.weatherLabelAr} · قلب الداو <bdi dir="ltr">{props.daoHeartScore.toFixed(2)}/100</bdi>
        </span>
      </header>}
      <div className={props.promoted ? 'contents' : 'relative'}>
      <div ref={host} role="button" tabIndex={0} aria-label={`تأمل الصاقل، ${noteAr}`}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (driver.current) driver.current.react({ kind:'tap', key:0, atMs:Date.now() });
          else fallback.current?.dispatchEvent(new MouseEvent('click', {clientX:e.currentTarget.getBoundingClientRect().left + e.currentTarget.clientWidth/2, clientY:e.currentTarget.getBoundingClientRect().top + e.currentTarget.clientHeight*.4}));
        }}
        className={`relative touch-pan-y ${props.promoted ? 'min-h-0 flex-1' : cinematic ? 'h-[220px] sm:h-[260px]' : 'h-[clamp(300px,94cqw,492px)]'}`}>
        <div ref={fallback} className={stageMode === 'fallback' ? 'absolute inset-0 [perspective:900px]' : 'hidden'}>
          <canvas className="absolute inset-0 size-full" />
          <div className="absolute inset-0">{stageMode === 'fallback' ? figure({ ...props, rank }, id) : null}</div>
          <canvas className="pointer-events-none absolute inset-0 size-full" />
        </div>
        {stageMode === 'loading' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_46%,rgba(45,212,191,0.16),rgba(6,18,42,0.98)_70%)]"
          >
            <span className="relative flex size-16 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full border border-cyan-300/35" />
              <span className="size-10 rounded-full border border-amber-200/55 bg-cyan-400/10 shadow-[0_0_28px_rgba(45,212,191,0.35)]" />
            </span>
            <span className="text-xs font-medium text-sky-200/80">جارٍ إيقاظ تجسيد العالم…</span>
          </div>
        )}
      </div>
      {!cinematic && !props.promoted && <StageOverlayControls props={props} gpu={gpu} orbit={orbit}
        toggleOrbit={() => { driver.current?.setOrbit(!orbit); setOrbit(!orbit); }}
        reset={() => driver.current?.reset()} />}
      </div>
      {!props.promoted && <p aria-live="polite" className="m-0 px-3 py-2 text-center text-sm text-[#ffdfa1]">{noteAr}</p>}

    </section>
  );
}

export default InnerWorld3DStage;
