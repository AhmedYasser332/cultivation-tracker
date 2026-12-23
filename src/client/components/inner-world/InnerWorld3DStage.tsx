'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { MotionMode } from '@/client/types/bootstrap';
import { PIVOTAL_RANKS } from '@/domain/inner-world';
import type { InnerWorldLandmarksMap } from '@/domain/types';
import { clamp, gold, ice, renderScene, seed, tau, tint, type Reaction, type Ripple } from './inner-world-stage-fx';

export interface InnerWorldActionEvent {
  key: number;
  kind: 'upgrade' | 'refine' | 'scope' | 'breakthrough';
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
  paused?: boolean;
  motionMode?: MotionMode;
  mode?: 'sanctum' | 'breakthrough';
  fromRank?: number;
  breakthroughKey?: number;
}

type Stage = InnerWorld3DStageProps;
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

const { sin, cos } = Math;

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
      {Array.from({ length: 6 + gardens }, (_, i) => {
        const angle = 82 - i * 59 / (6 + gardens);
        return [-1, 1].map(side =>
          <path key={side * (i + 1)} transform={`translate(0 177) rotate(${side * angle}) scale(1 ${1 + .08 * gardens})`}
            d="M0 0Q-36 -30 0 -109Q36 -30 0 0" fill={paint('petal')} stroke={gardens ? '#78efcb' : gold} strokeWidth=".9" />);
      })}
      <g data-cultivator="">
        <g transform="translate(0 -129)" opacity={.46 + soul * .09}>
          <circle r={64 + soul * 3} fill={paint('fire')} opacity=".55" />
          <circle r={45 + soul + (s.rank >= 26 ? 4 : 0)} fill="none" stroke={gold} strokeWidth={1 + soul * .34} />
          <circle r="55" fill="none" stroke={gold} strokeWidth="3" strokeDasharray="1 5" />
        </g>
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
      </g>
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

function mountScene(host: HTMLDivElement, setDisplayRank: (rank: number) => void,
  lastHandledEventKey: { current: number | undefined }) {
  const back = host.querySelector('canvas')!.getContext('2d');
  const front = host.querySelector<HTMLCanvasElement>('canvas:last-child')!.getContext('2d');
  if (!back || !front) return;
  const rig = host.querySelector('div')!;
  const body = rig.querySelector<SVGGElement>('[data-cultivator]')!;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isStill = (s: Stage | undefined) => {
    const mode = s?.motionMode ?? 'full';
    return mode === 'reduced' || (mode === 'system' && motion.matches);
  };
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
    body.setAttribute('transform', `translate(0 ${-lift})`);
    for (const g of spins) g.setAttribute('transform', `rotate(${t * Number(g.dataset.spin)})`);
    shimmer?.setAttribute('opacity', String(.82 + .18 * cos(t * 2)));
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
    if (ripples.length > 6) ripples.shift();
  }

  const onResize = () => resize();
  const size = new ResizeObserver(onResize);
  const viewport = new IntersectionObserver(entries => {
    if (!stage || stage.paused) return;
    visible = entries.at(-1)?.isIntersecting ?? false;
    refresh();
  });
  size.observe(host);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', center);
  host.addEventListener('click', tap);
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', onResize);
  return {
    bindSvg() {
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
      } else if (!event && prev && !cinematic && prev.mode !== 'breakthrough') {
        if (prev.rank !== next.rank) action = { kind: 'breakthrough', start: time };
        else if ((next.upgradePulseKey ?? 0) > (prev.upgradePulseKey ?? 0)) action = { kind: 'upgrade', start: time };
        else if (prev.scope !== next.scope) action = { kind: 'scope', start: time };
      }
      if (still) breakthroughStartTime = -Infinity;
      syncRank(next);
      if (next.paused) {
        stop();
        viewport.disconnect();
        visible = false;
        return;
      }
      if (!prev || prev.paused) viewport.observe(host);
      if (still || (!frame && visible)) refresh();
    },
    dispose() {
      stage = undefined;
      stop();
      lastHandledEventKey.current = undefined;
      size.disconnect();
      viewport.disconnect();
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', center);
      host.removeEventListener('click', tap);
      motion.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('resize', onResize);
    },
  };
}

export function InnerWorld3DStage(props: InnerWorld3DStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountScene>>(undefined);
  const lastHandledEventKey = useRef<number | undefined>(undefined);
  const cinematic = props.mode === 'breakthrough';
  const [shown, setDisplayRank] = useState(cinematic ? props.fromRank ?? props.rank : props.rank);
  const displayRank = cinematic ? shown : props.rank;
  const id = useId();
  const { realmNameAr, weatherTone, weatherLabelAr, daoHeartScore, scope } = props;
  const tone = { jade: '#70edbe', gold, danger: '#ff9aa9' }[weatherTone];

  useLayoutEffect(() => {
    const renderer = mountScene(host.current!, setDisplayRank, lastHandledEventKey);
    scene.current = renderer;
    return () => renderer?.dispose();
  }, []);
  useLayoutEffect(() => { scene.current?.bindSvg(); }, [displayRank]);
  useLayoutEffect(() => { scene.current?.update(props); }, [props]);

  const rankLabel = <span dir="ltr" className="inline-block whitespace-nowrap">{displayRank}/39</span>;
  const liveRank = props.currentRank ?? props.rank;
  const isPreviewingHistory = !cinematic && props.rank < liveRank;

  return (
    <section dir="rtl" lang="ar" aria-label="العالم الداخلي" data-realm-tier={props.realmTier}
      className="@container relative isolate min-w-0 overflow-hidden rounded-2xl border border-cyan-100/20 text-[#edf5ff] not-italic tabular-nums"
      style={{ letterSpacing: 0, background: props.tribulationActive
        ? 'radial-gradient(ellipse, #331637, #100d26 56%, #070816)'
        : 'radial-gradient(ellipse, #102f47, #071329 54%, #030914)' }}>
      {cinematic ? (
        <span aria-live="polite"
          className="pointer-events-none absolute start-2 top-2 z-10 rounded-full border border-amber-200/30 bg-slate-950/75 px-3 py-1 text-xs font-semibold text-amber-100">
          رتبة {rankLabel}
        </span>
      ) : (
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 text-sm">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h3 className="text-2xl leading-tight font-bold @lg:text-3xl" style={{ fontFamily: 'Amiri, serif' }}>{realmNameAr}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[#c2d9ee]">
              <span>
                رتبة {rankLabel}
              </span>
              {isPreviewingHistory && (
                <span className="rounded-md border border-amber-300/40 bg-amber-300/15 px-2 py-0.5 text-xs font-semibold text-amber-200">
                  معاينة مرتبة سابقة
                </span>
              )}
              {PIVOTAL_RANKS.has(displayRank) && <span className="rounded-md bg-amber-300/10 px-2 py-0.5 text-xs text-amber-200">تحول محوري</span>}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs @lg:flex-col @lg:items-end @lg:text-sm">
            <span className="rounded-full border bg-black/20 px-3 py-1 [overflow-wrap:anywhere]" style={{ color: tone, borderColor: tone + '66' }}>
              {weatherLabelAr}
            </span>
            <span className="font-bold text-amber-200">
              قلب الداو <span dir="ltr" className="inline-block whitespace-nowrap">{daoHeartScore.toFixed(2)}/100</span>
            </span>
          </div>
        </header>
      )}
      <div ref={host} role="img" aria-label={`صاقل في جلسة تأمل، ${notes[displayRank - 1]}`}
        className={`relative [perspective:900px] ${cinematic ? 'h-[220px] sm:h-[260px]' : 'h-[clamp(300px,94cqw,492px)]'}`}>
        <canvas className="absolute inset-0 size-full" />
        <div className="absolute inset-0 will-change-transform">{figure({ ...props, rank: displayRank }, id)}</div>
        <canvas className="pointer-events-none absolute inset-0 size-full" />
      </div>
      {!cinematic && (
        <footer className="space-y-2.5 px-2 pb-3 @lg:px-4">
          <p aria-live="polite" className="m-0 text-center text-sm text-[#ffdfa1]">{notes[displayRank - 1]}</p>
          <div role="group" aria-label="نطاق العالم" className="grid grid-cols-3 gap-1 rounded-xl border border-sky-200/20 bg-black/25 p-1">
            {scopes.map(([key, label]) =>
              <button key={key} type="button" aria-pressed={scope === key} onClick={() => props.onScopeChange?.(key)}
                className="min-h-[44px] min-w-0 cursor-pointer rounded-lg border border-transparent px-1 py-1 text-xs leading-relaxed font-semibold text-balance text-sky-100 hover:bg-sky-200/10 focus-visible:outline-2 focus-visible:outline-amber-200 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-300/15 aria-pressed:text-cyan-100 @lg:text-sm">
                {label}
              </button>)}
          </div>
          {liveRank > 1 && props.onPreviewRankChange && (
            <div className="rounded-xl border border-sky-200/20 bg-black/30 px-2.5 py-2">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-sky-100">
                  أرشيف تطور الشكل (رتبة <bdi dir="ltr">1–{liveRank}</bdi>)
                </span>
                {isPreviewingHistory ? (
                  <button
                    type="button"
                    onClick={() => props.onPreviewRankChange?.(null)}
                    className="min-h-[32px] cursor-pointer rounded-lg border border-amber-300/40 bg-amber-300/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-300/25"
                  >
                    العودة لمرتبتي (<bdi dir="ltr">#{liveRank}</bdi>)
                  </button>
                ) : (
                  <span className="text-[11px] text-[#c2d9ee]">مرتبتك الحالية</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={props.rank <= 1}
                  onClick={() => props.onPreviewRankChange?.(Math.max(1, props.rank - 1))}
                  aria-label="المرتبة السابقة"
                  className="min-h-[44px] min-w-[44px] shrink-0 cursor-pointer rounded-lg border border-sky-200/25 bg-black/30 px-2 text-xs font-bold text-sky-100 hover:bg-sky-200/15 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  السابق
                </button>
                <input
                  type="range"
                  dir="ltr"
                  min={1}
                  max={liveRank}
                  step={1}
                  value={props.rank}
                  aria-label="استعراض شكل المراتب السابقة"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    props.onPreviewRankChange?.(next >= liveRank ? null : next);
                  }}
                  className="min-h-[44px] min-w-0 flex-1 accent-[#56e4ac]"
                />
                <button
                  type="button"
                  disabled={props.rank >= liveRank}
                  onClick={() => {
                    const next = Math.min(liveRank, props.rank + 1);
                    props.onPreviewRankChange?.(next >= liveRank ? null : next);
                  }}
                  aria-label="المرتبة التالية"
                  className="min-h-[44px] min-w-[44px] shrink-0 cursor-pointer rounded-lg border border-sky-200/25 bg-black/30 px-2 text-xs font-bold text-sky-100 hover:bg-sky-200/15 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  التالي
                </button>
              </div>
            </div>
          )}
        </footer>
      )}
    </section>
  );
}

export default InnerWorld3DStage;
