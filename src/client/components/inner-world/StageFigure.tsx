import type { InnerWorld3DStageProps as Stage } from './InnerWorld3DStage';
import { clamp, gold, ice, seed, tau, tint } from './inner-world-stage-fx';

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

export function figure(s: Stage, id: string) {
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
        <path d="M-24 -132Q-24 -158 0 -158T24 -132V-119Q22 -99 0 -97Q-22 -99 -24 -119Z" fill="#d2ac92" />
        <path d="M-24 -122Q-34 -163 -3 -165Q31 -168 24 -122L19 -143Q2 -150 -19 -143Z" fill="#09192b" stroke={paint('rim')} />
        <path d="M-25 -146Q0 -155 25 -146" stroke={gold} strokeWidth="3" fill="none" />
        <path d="M-24 -127Q-18 -110 0 -110T24 -127L22 -109Q19 -96 0 -90Q-19 -96 -22 -109Z" fill="#081624" />
        {[-1, 1].map(side =>
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M19 -87Q14 -64 -9 -33L0 -14Q35 -53 46 -76Z" fill={paint('silk')} stroke={paint('metal')} strokeWidth="1.5" />
            <path d="M59 -70C85 -22 48 -7 58 45Q78 58 99 31Q97 91 42 78L40 40Q63 6 59 -70" fill={paint('silk')} />
            <path d="M73 -52Q79 -16 60 13M93 3Q87 38 64 45M95 57Q68 74 41 60" fill="none" stroke={paint('rim')} opacity=".59" />
            <path d="M0 96C64 89 126 82 136 121Q119 162 0 146L-50 130Z" fill={paint('head')} />
            <path d="M126 112Q56 91 -36 136M106 141Q66 145 15 139" fill="none" stroke={paint('rim')} opacity=".62" />
            <path d="M0 -88V34L88 125M0 -60Q66 -43 75 28Q81 60 38 59" fill="none" stroke={color}
              strokeWidth={1 + vein * .4} strokeDasharray="8 3" opacity={.24 + vein * .14} />
          </g>)}
        {s.rank > 1 && <circle cy="34" r="106" fill={paint('fire')} opacity={s.scope === 'primary' ? .92 : .63} />}
        {s.rank >= 13 && starNet(s, id)}
        {s.rank > 1 && portal(s.rank, color, id)}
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
