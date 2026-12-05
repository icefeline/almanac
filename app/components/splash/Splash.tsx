'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';

/**
 * The date's splash on the tear-off calendar, in a few printed treatments. Every one is drawn from the same shape: a
 * body of round lobes with long needles thrown out of it, holes knocked through the lobes, ink droplets around it. Each
 * day's date seeds its own shape, so no two days print the same splash.
 *
 *   splat      cobalt ink, solid in the middle and grainy where it bled, a scratchy outline printed off register
 *   spill      the splat as spilt ink, marbled: soft, swirled, heavily grained, lime and cobalt meeting at a thin seam
 *   cyanotype  a perforated stamp of soft grainy blue with the splash left as bare paper, like a sun print
 *   net        the splash only as a glowing cobalt line, cells and all, over a field of lime halftone dots
 *   two-up     a scratchy ink drawing of the shape, with the cobalt print of it landed well off to one side
 *   overprint  two passes of a riso: cobalt and lime, a little apart, darkening where they cross
 *
 * Colours come from the page: --accent-c (cobalt by day, lime at night), --t-ink, and the paper passed in. The tear
 * sheet uses `spill`; the others live in the splash lab (/splash-lab) to be compared.
 */

export type SplashVariant = 'splat' | 'spill' | 'cyanotype' | 'net' | 'two-up' | 'overprint';
export const SPLASH_VARIANTS: SplashVariant[] = ['splat', 'spill', 'cyanotype', 'net', 'two-up', 'overprint'];

/** A small seeded generator, so a given day always draws the same splash. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// how hard each needle's sides bow inward: lower is thinner and longer-looking, too low and the ink can't reach along
const BOW = 0.56;

function burstFor(seed: number, aspect = 1) {
  const r = seeded(seed * 977 + 13);
  const n = 8 + Math.floor(r() * 4);
  const start = r() * Math.PI * 2;
  const lens = Array.from({ length: n }, () => 33 + r() * 17);
  // the spikes are spread unevenly, then rescaled to close the circle exactly
  const raw: number[] = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    raw.push(acc);
    acc += 0.62 + r() * 0.76;
  }
  const ang = raw.map((v) => start + (v / acc) * Math.PI * 2);
  const at = (a: number, rad: number): [number, number] => [Math.cos(a) * rad, Math.sin(a) * rad];
  // with room to spare sideways, every spike's reach is stretched that way: the splash gets wide, not just big
  const tips = ang.map((a, i) => {
    const [x, y] = at(a, lens[i]);
    return [x * aspect, y] as [number, number];
  });
  const valleys = ang.map((a, i) => {
    const b = i === n - 1 ? ang[0] + Math.PI * 2 : ang[i + 1];
    const mid = (a + b) / 2 + (r() - 0.5) * 0.1;
    const [vx, vy] = at(mid, 10 + r() * 4);
    return [vx * (1 + (aspect - 1) * 0.25), vy] as [number, number];
  });
  const f = (x: number) => x.toFixed(2);
  let d = `M${f(tips[0][0])},${f(tips[0][1])}`;
  for (let i = 0; i < n; i++) {
    const v = valleys[i];
    const nx = tips[(i + 1) % n];
    d += ` Q${f(((tips[i][0] + v[0]) / 2) * BOW)},${f(((tips[i][1] + v[1]) / 2) * BOW)} ${f(v[0])},${f(v[1])}`;
    d += ` Q${f(((v[0] + nx[0]) / 2) * BOW)},${f(((v[1] + nx[1]) / 2) * BOW)} ${f(nx[0])},${f(nx[1])}`;
  }
  d += 'Z';
  // the body: a round middle for the date, and lobes around it like cells, most with a hole through
  const sx = 1 + (aspect - 1) * 0.3;
  const lobes: { x: number; y: number; r: number }[] = [{ x: 0, y: 0, r: 12.5 }];
  const holes: { x: number; y: number; r: number }[] = [];
  const nl = 5 + Math.floor(r() * 3);
  const l0 = r() * Math.PI * 2;
  for (let i = 0; i < nl; i++) {
    const a = l0 + (i / nl) * Math.PI * 2 + (r() - 0.5) * 0.5;
    const dist = 12 + r() * 6;
    const rad = 5.5 + r() * 4.5;
    const [x, y] = at(a, dist);
    lobes.push({ x: x * sx, y, r: rad });
    if (rad > 6 && r() < 0.85) {
      const [hx, hy] = at(a, dist + rad * 0.12);
      holes.push({ x: hx * sx, y: hy, r: rad * (0.45 + r() * 0.22) });
    }
  }
  for (let i = 0; i < 4; i++) {
    const [x, y] = at(r() * Math.PI * 2, 14.5 + r() * 4);
    holes.push({ x: x * sx, y, r: 1.4 + r() * 1.8 });
  }
  // the droplets: round, mostly small, a few heavy ones, thrown out along the spikes and around
  const dots: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i < 34; i++) {
    const along = r() < 0.5;
    const a = along ? ang[Math.floor(r() * n)] + (r() - 0.5) * 0.25 : r() * Math.PI * 2;
    const rad = along ? 26 + r() * 22 : 18 + Math.sqrt(r()) * 30;
    const [x, y] = at(a, rad);
    dots.push({ x: x * aspect, y, s: 0.35 + Math.pow(r(), 2.4) * 1.6 });
  }
  return { d, dots, lobes, holes };
}

/** spill tones from thin ink to thick, as 0..1 channel tables. Like a marbled two-ink print, the two colours meet at a
 * thin darker seam rather than fading one into the other, and most of it is colour: by day lime where the ink runs
 * thin, a narrow deep-cobalt seam, then cobalt in the thick of it, lifting a little at the very core. By night, on the
 * dark paper, the other way about: cobalt at the edge, the seam, then lime. */
const tones = (stops: [number, number, number][]) =>
  [0, 1, 2].map((c) => stops.map((s) => (s[c] / 255).toFixed(3)).join(' '));
const SPILL_DAY = tones([[201, 242, 78], [201, 242, 78], [180, 228, 72], [36, 46, 150], [43, 53, 214], [43, 53, 214], [56, 66, 222], [92, 102, 238]]);
const SPILL_NIGHT = tones([[52, 62, 222], [43, 53, 214], [43, 53, 214], [24, 34, 110], [190, 234, 74], [201, 242, 78], [214, 246, 110], [232, 250, 160]]);

const COBALT = 'var(--accent-c, #2B35D6)';
const LIME = 'var(--lime-c, #C9F24E)';
const INK = 'var(--t-ink, #15200F)';

export default function Splash({
  variant,
  day,
  seed,
  aspect,
  paper,
  ghost = false,
}: {
  variant: SplashVariant;
  day: number;
  seed: number;
  aspect: number;
  paper: string;
  /** tomorrow's, showing through from the page below */
  ghost?: boolean;
}) {
  const star = burstFor(seed, aspect);
  const uid = useId().replace(/:/g, '');
  // the spill glides unless the reader has asked for less motion
  const [calm, setCalm] = useState(true);
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setCalm(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  const id = (k: string) => `${k}-${uid}`;
  const W = 120 * aspect;

  const shape = (
    <>
      <path d={star.d} />
      {star.lobes.map((l, i) => (
        <circle key={i} cx={l.x.toFixed(2)} cy={l.y.toFixed(2)} r={l.r.toFixed(2)} />
      ))}
    </>
  );
  const drops = star.dots.map((p, i) => <circle key={i} cx={p.x.toFixed(2)} cy={p.y.toFixed(2)} r={p.s.toFixed(2)} />);
  const date = (fill: string, dx = 0, dy = 0) => (
    <text
      x={dx}
      y={1 + dy}
      textAnchor="middle"
      dominantBaseline="central"
      fontFamily="var(--font-vt323), monospace"
      fontSize={String(day > 9 ? 17 : 24)}
      style={{ fill }}
    >
      {day}
    </text>
  );

  // ── the filters every variant draws on ─────────────────────────────────────
  const holesMask = (
    <mask id={id('holes')} maskUnits="userSpaceOnUse" x={-W / 2} y={-60} width={W} height={120}>
      <rect x={-W / 2} y={-60} width={W} height={120} fill="#fff" />
      {star.holes.map((h, i) => (
        <circle key={i} cx={h.x.toFixed(2)} cy={h.y.toFixed(2)} r={h.r.toFixed(2)} fill="#000" />
      ))}
    </mask>
  );
  /** ink soaked into paper, printed in one bit: solid in the middle, only the bled edge breaks into grain */
  const inkFilter = (name: string, colour: string, bleed = 0.4, s = seed) => (
    <filter id={id(name)} x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed={s % 97} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="rough" />
      <feGaussianBlur in="rough" stdDeviation={bleed} result="soft" />
      <feTurbulence type="fractalNoise" baseFrequency="3" numOctaves="1" seed={(s % 89) + 3} result="g" />
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="ga" />
      <feComposite in="soft" in2="ga" operator="arithmetic" k1="0" k2="3.4" k3="-1.6" k4="-0.45" result="mix" />
      <feComponentTransfer in="mix" result="bit">
        <feFuncA type="discrete" tableValues="0 1" />
      </feComponentTransfer>
      <feFlood style={{ floodColor: colour }} result="c" />
      <feComposite in="c" in2="bit" operator="in" />
    </filter>
  );
  /** a scratchy line round the outside of whatever it is given, with an optional glow */
  const edgeFilter = (name: string, colour: string, width = 0.32, glow = 0) => (
    <filter id={id(name)} x="-20%" y="-20%" width="140%" height="140%">
      <feMorphology in="SourceAlpha" operator="dilate" radius={width} result="fat" />
      <feComposite in="fat" in2="SourceAlpha" operator="out" result="ring" />
      <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed={(seed % 71) + 5} result="n" />
      <feDisplacementMap in="ring" in2="n" scale="0.75" xChannelSelector="R" yChannelSelector="G" result="shaky" />
      <feFlood style={{ floodColor: colour }} result="c" />
      <feComposite in="c" in2="shaky" operator="in" result="line" />
      {glow > 0 ? (
        <>
          <feGaussianBlur in="line" stdDeviation={glow} result="glow" />
          <feMerge>
            <feMergeNode in="glow" />
            <feMergeNode in="glow" />
            <feMergeNode in="line" />
          </feMerge>
        </>
      ) : (
        <feMerge>
          <feMergeNode in="line" />
        </feMerge>
      )}
    </filter>
  );
  /** the shape, holes and all, as a black silhouette for a filter to work on */
  const silhouette = (
    <g mask={`url(#${id('holes')})`} fill="#000">
      {shape}
    </g>
  );

  let body: ReactNode;
  let defs: ReactNode;

  if (ghost && variant === 'cyanotype') {
    // a stamp doesn't show through as a line; the page below is just paper
    return null;
  } else if (variant === 'spill') {
    const glide = !calm && !ghost;
    // ink density, not a shape: the splash drawn soft and doubled (a thin pool round a thick middle), swirled by a slow
    // current, blurred, made grainy, then coloured by how thick it lies
    const spillFilter = (name: string, t: string[]) => (
      <filter id={id(name)} x="-35%" y="-35%" width="170%" height="170%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="1" seed={seed % 97} result="flow0" />
        {/* the current drifts slowly under the ink, so the spill glides and curls; the grain below stays put, like paper */}
        <feOffset in="flow0" dx="0" dy="0" result="flow">
          {glide && (
            <>
              <animate attributeName="dx" values="0;14;-9;0" dur="15s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1" />
              <animate attributeName="dy" values="0;-11;12;0" dur="19s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1" />
            </>
          )}
        </feOffset>
        <feDisplacementMap in="SourceGraphic" in2="flow" scale="14" xChannelSelector="R" yChannelSelector="B" result="swirl">
          {glide && <animate attributeName="scale" values="14;21;10;14" dur="11s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1" />}
        </feDisplacementMap>
        <feGaussianBlur in="swirl" stdDeviation="3" result="soft" />
        <feTurbulence type="fractalNoise" baseFrequency="5" numOctaves="1" seed={(seed % 89) + 7} result="g" />
        <feComponentTransfer in="g" result="grain">
          <feFuncA type="linear" slope="4" intercept="-1.5" />
        </feComponentTransfer>
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="ga" />
        <feComposite in="soft" in2="ga" operator="arithmetic" k1="0.36" k2="0.82" k3="0" k4="0" result="dense" />
        <feColorMatrix in="dense" type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0" result="d" />
        <feComponentTransfer in="d">
          <feFuncR type="table" tableValues={t[0]} />
          <feFuncG type="table" tableValues={t[1]} />
          <feFuncB type="table" tableValues={t[2]} />
          <feFuncA type="table" tableValues="0 0.7 1 1 1 1 1 1" />
        </feComponentTransfer>
      </filter>
    );
    const ink = (
      <g fill="#000" mask={`url(#${id('spillHoles')})`}>
        {/* a thin pool spreading round the thick middle, and the needles drawn fat so they run like spilt streams */}
        <g opacity={0.3} transform="scale(1.32)">
          {shape}
        </g>
        <path d={star.d} stroke="#000" strokeWidth={2.2} strokeLinejoin="round" opacity={0.75} />
        {shape}
        {drops}
      </g>
    );
    defs = (
      <>
        {/* the spill's own holes: the soft blur closes in on a hole from every side, so they're cut wider here to still
            open up as pools of paper once it has */}
        <mask id={id('spillHoles')} maskUnits="userSpaceOnUse" x={-W / 2} y={-60} width={W} height={120}>
          <rect x={-W / 2} y={-60} width={W} height={120} fill="#fff" />
          {star.holes.map((h, i) => (
            <circle key={i} cx={h.x.toFixed(2)} cy={h.y.toFixed(2)} r={(h.r * 1.12 + 1.1).toFixed(2)} fill="#000" />
          ))}
        </mask>
        {spillFilter('spillD', SPILL_DAY)}
        {spillFilter('spillN', SPILL_NIGHT)}
      </>
    );
    body = (
      <g opacity={ghost ? 0.16 : 1}>
        <style>{`.spl-n{display:none}[data-night] .spl-n{display:inline}[data-night] .spl-d{display:none}`}</style>
        <g className="spl-d" filter={`url(#${id('spillD')})`}>{ink}</g>
        <g className="spl-n" filter={`url(#${id('spillN')})`}>{ink}</g>
        {!ghost && date(paper)}
      </g>
    );
  } else if (ghost) {
    // tomorrow, in every variant: just its line, glowing faintly
    defs = (
      <>
        {holesMask}
        {edgeFilter('edge', COBALT, 0.32, 0.9)}
      </>
    );
    body = <g filter={`url(#${id('edge')})`}>{silhouette}</g>;
  } else if (variant === 'splat') {
    defs = (
      <>
        {holesMask}
        {inkFilter('ink', COBALT)}
        {edgeFilter('edge', INK)}
      </>
    );
    body = (
      <>
        <g filter={`url(#${id('ink')})`} fill="#000">
          {drops}
          <g mask={`url(#${id('holes')})`}>{shape}</g>
        </g>
        <g filter={`url(#${id('edge')})`} transform="translate(-1.6 -1.1)">
          {silhouette}
        </g>
        {date(paper)}
      </>
    );
  } else if (variant === 'cyanotype') {
    // a stamp: a rectangle with a perforated edge, filled with soft grainy blue, the splash left as bare paper
    const hw = Math.min(44 * aspect, 46 + (aspect - 1) * 30);
    const hh = 44;
    const perf: ReactNode[] = [];
    const step = 4.4;
    for (let x = -hw; x <= hw + 0.01; x += step) {
      perf.push(<circle key={`t${x}`} cx={x} cy={-hh} r={1.7} fill="#000" />, <circle key={`b${x}`} cx={x} cy={hh} r={1.7} fill="#000" />);
    }
    for (let y = -hh; y <= hh + 0.01; y += step) {
      perf.push(<circle key={`l${y}`} cx={-hw} cy={y} r={1.7} fill="#000" />, <circle key={`r${y}`} cx={hw} cy={y} r={1.7} fill="#000" />);
    }
    defs = (
      <>
        {holesMask}
        <mask id={id('print')} maskUnits="userSpaceOnUse" x={-W / 2} y={-60} width={W} height={120}>
          <rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} fill="#fff" />
          {perf}
          <g mask={`url(#${id('holes')})`} fill="#000">
            {shape}
          </g>
          <g fill="#000">{drops}</g>
        </mask>
        {/* a sun print: everything soft, the blue uneven all through, the paper's grain showing in it */}
        <filter id={id('sun')} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed={seed % 97} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feGaussianBlur in="rough" stdDeviation="0.9" result="soft" />
          <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed={(seed % 89) + 3} result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="ga" />
          <feComposite in="soft" in2="ga" operator="arithmetic" k1="0" k2="1.5" k3="-0.6" k4="0" result="m" />
          <feFlood style={{ floodColor: COBALT }} result="c" />
          <feComposite in="c" in2="m" operator="in" />
        </filter>
      </>
    );
    body = (
      <>
        <g filter={`url(#${id('sun')})`}>
          <rect x={-hw - 2} y={-hh - 2} width={hw * 2 + 4} height={hh * 2 + 4} fill="#000" mask={`url(#${id('print')})`} />
        </g>
        {date(COBALT)}
      </>
    );
  } else if (variant === 'net') {
    // a field of lime halftone, densest in the middle, and the splash only as a glowing cobalt line over it
    defs = (
      <>
        {holesMask}
        {edgeFilter('edge', COBALT, 0.45, 1.4)}
        <radialGradient id={id('fade')} cx="0" cy="0" r={46} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.7" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <pattern id={id('dots')} width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
          <circle cx="1.2" cy="1.2" r="0.75" style={{ fill: LIME }} />
        </pattern>
        <mask id={id('field')} maskUnits="userSpaceOnUse" x={-W / 2} y={-60} width={W} height={120}>
          <rect x={-W / 2} y={-60} width={W} height={120} fill={`url(#${id('fade')})`} />
        </mask>
      </>
    );
    body = (
      <>
        <rect x={-W / 2} y={-55} width={W} height={110} fill={`url(#${id('dots')})`} mask={`url(#${id('field')})`} />
        <g filter={`url(#${id('edge')})`}>
          {silhouette}
          <g fill="#000">{drops}</g>
        </g>
        {date(INK)}
      </>
    );
  } else if (variant === 'two-up') {
    // the drawing where it belongs, the cobalt print of it landed well off to one side
    defs = (
      <>
        {holesMask}
        {inkFilter('ink', COBALT, 0.6)}
        {edgeFilter('edge', INK, 0.3)}
      </>
    );
    body = (
      <>
        <g filter={`url(#${id('ink')})`} fill="#000" transform={`translate(${(9 * aspect).toFixed(1)} 7)`}>
          {drops}
          <g mask={`url(#${id('holes')})`}>{shape}</g>
        </g>
        <g filter={`url(#${id('edge')})`}>{silhouette}</g>
        {date(INK)}
      </>
    );
  } else {
    // overprint: a cobalt pass and a lime pass, a little apart, multiplying where they cross
    defs = (
      <>
        {holesMask}
        {inkFilter('inkA', COBALT, 0.4)}
        {inkFilter('inkB', LIME, 0.4, seed + 17)}
      </>
    );
    body = (
      <>
        <g filter={`url(#${id('inkB')})`} fill="#000" transform="translate(2.6 1.8)" style={{ mixBlendMode: 'multiply' }}>
          {drops}
          <g mask={`url(#${id('holes')})`}>{shape}</g>
        </g>
        <g filter={`url(#${id('inkA')})`} fill="#000" style={{ mixBlendMode: 'multiply' }}>
          {drops}
          <g mask={`url(#${id('holes')})`}>{shape}</g>
        </g>
        {date(paper)}
      </>
    );
  }

  return (
    <svg
      viewBox={`${-50 * aspect} -50 ${100 * aspect} 100`}
      style={{ display: 'block', width: '100%', height: '100%', overflow: 'visible', isolation: 'isolate' }}
      aria-hidden={ghost ? true : undefined}
      role={ghost ? undefined : 'img'}
      aria-label={ghost ? undefined : `the ${day}`}
    >
      <defs>{defs}</defs>
      {body}
    </svg>
  );
}
