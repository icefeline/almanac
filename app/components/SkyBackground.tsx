'use client';

import { useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { skyMoment, skyPalette, type SkyMoment, type SkyStop } from '@/lib/utils/sky-time';
import { drawGarden, gardenFor, islandPose, orbPose, readDraws, type Plant } from '@/lib/utils/garden';
import { paintCreatures } from '@/lib/utils/creatures';
import { getHere } from '@/lib/utils/here';
import { applySkyFx, readSkyFx, rgbSplitClouds } from '@/lib/utils/sky-fx';

// Dev only: a pill that pins the sky to an hour and cycles the card-name face. `NODE_ENV` is fixed at build time, so in a
// production build this is `null` and the component's code is never bundled.
const TimeSwitch = process.env.NODE_ENV === 'production' ? null : dynamic(() => import('./TimeSwitch'), { ssr: false });

/**
 * The sky behind everything: soft drifting clouds, ordered-dithered down to a
 * handful of colours, tinted by the real sun — and a garden growing in it.
 *
 * Fixed and inert. Rendered into a small canvas and scaled up with
 * `image-rendering: pixelated`, so every dither dot is a chunky square; the
 * 90s/2000s look is the resolution, not a filter.
 *
 * The garden (lib/utils/garden.ts) is painted as coverage into an offscreen
 * canvas, then composited in the same pass as the clouds: same Bayer matrix, same
 * lit/shaded split, palette tinted from the sky. It is made of cloud, not laid
 * over it.
 *
 * Time of day comes from lib/utils/sky-time.ts: real solar altitude when the
 * reader has a cached location, the device clock otherwise. `?sky=HH:MM` pins
 * the clock, which is how the other hours get checked without waiting for them.
 *
 * Motion is slow on purpose (~8fps) and stops under prefers-reduced-motion,
 * leaving one still frame that is refreshed each minute.
 */

// through the gates on the islands, another hour (see PORTAL in garden.ts)
const PORTAL_NIGHT: [number, number, number][] = [[14, 20, 58], [30, 40, 96]];
const PORTAL_STAR: [number, number, number] = [255, 246, 214];
const PORTAL_DAY: [number, number, number][] = [[96, 156, 236], [190, 220, 250]];
// css px per canvas pixel. A phone is a quarter of a desktop's width, so at the same 2px its garden would be drawn
// with a quarter of the detail and look chunky; small screens get 1px instead, which on a 3x display is about the
// same physical dot as 2px on a 2x desktop, and about as many pixels to draw. Steps up once if the device can't keep pace.
const basePixel = () => (window.innerWidth < 768 ? 1 : 2);
let PIXEL = 2;
let coarsened = false;
const FPS = 8;

// 8×8 Bayer matrix, normalised to 0..1
const BAYER = (() => {
  const m4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const out = new Float32Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const q = m4[(y % 4) * 4 + (x % 4)];
      const quad = (y >= 4 ? 2 : 0) + (x >= 4 ? 1 : 0);
      out[y * 8 + x] = (q * 4 + [0, 2, 3, 1][quad] + 0.5) / 64;
    }
  }
  return out;
})();

// value noise on a hashed lattice
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number): number {
  return (
    noise(x, y) * 0.62 +
    noise(x * 2.03, y * 2.03 + 11.7) * 0.28 +
    noise(x * 4.11, y * 4.11 + 3.3) * 0.1
  );
}

type RGB = [number, number, number];

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix3(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function parseOverride(): Date | null {
  try {
    const m = /[?&]sky=(\d{1,2}):(\d{2})/.exec(window.location.search);
    if (!m) return null;
    const d = new Date();
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d;
  } catch {
    return null;
  }
}

export default function SkyBackground({ bare = false }: { bare?: boolean } = {}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // dev only, for the sky lab: ?still=1 parks everything at home, ?t=120 starts the clock two minutes in
    const devParams = process.env.NODE_ENV !== 'production' ? new URLSearchParams(window.location.search) : null;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || devParams?.get('still') === '1';
    let override = parseOverride();
    let forced: SkyMoment | null = null; // TEMP: set by the time switcher
    let where: { latitude: number; longitude: number } | null = null;
    let palette: SkyStop = skyPalette(skyMoment(override ?? new Date(), null));
    let ramp: RGB[] = [];
    let cl: RGB = [255, 255, 255];
    let cs: RGB = [150, 180, 210];
    // the garden wears the sky's own light: cloud colours pulled toward green and pink
    let leafLit: RGB = cl;
    let leafShade: RGB = cs;
    let bloomLit: RGB = cl;
    let bloomShade: RGB = cs;
    let stars = 0;
    let open = 0;
    // each island wears its own soft colour, so they read as objects against the clouds
    // the garden's colours: flower 0 pink · 1 lilac · 2 butter · 3 coral · 4 red; leaf 0 fresh · 1 moss · 2 sage · 3 cream
    let bloomLitV: RGB[] = [];
    let bloomShadeV: RGB[] = [];
    let leafLitV: RGB[] = [];
    let leafShadeV: RGB[] = [];
    let wing: RGB = [168, 214, 150];
    let wingEdge: RGB = [236, 206, 120];
    let islandLit: RGB[] = [];
    let islandShade: RGB[] = [];
    let altitude = 0;
    let glow: RGB = [236, 255, 140];
    let w = 0;
    let h = 0;
    let img: ImageData | null = null;
    // per frame: which pixels are cloud (for the rgb split), and the garden painted over it afterwards
    let cloudMask = new Uint8Array(0);
    let over = new Uint8ClampedArray(0);
    let raf = 0;
    let slow = 0;
    let last = 0;
    const seed = Math.random() * 1000;
    const t0 = performance.now() - Number(devParams?.get('t') ?? 0) * 1000;
    // EXPERIMENTAL, dev only: a post-effect over the whole frame, picked by the fx button
    let fx = readSkyFx();

    // the garden is drawn offscreen, then read back as coverage
    const gcanvas = document.createElement('canvas');
    const gctx = gcanvas.getContext('2d', { willReadFrequently: true });
    let plants: Plant[] = [];
    const seen = new Set<string>();
    // Your readings, as plants. Anything that wasn't here at mount (a card drawn while
    // the page is open) starts from seed now instead of appearing fully grown.
    const loadGarden = (initial: boolean) => {
      const next = gardenFor(readDraws(), Date.now());
      const now = (performance.now() - t0) / 1000;
      for (const p of next) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        if (!initial) {
          p.delay = now + 0.5;
          p.duration = 20;
        }
      }
      plants = next;
    };
    loadGarden(true);

    const refreshPalette = () => {
      const m = forced ?? skyMoment(override ?? new Date(), where);
      palette = skyPalette(m);
      const top = rgb(palette.top);
      const mid = rgb(palette.mid);
      const hor = rgb(palette.horizon);
      // a 9-step ramp top → horizon; the dither picks between neighbours
      ramp = [];
      for (let k = 0; k < 9; k++) {
        const f = k / 8;
        ramp.push(f < 0.5 ? mix3(top, mid, f * 2) : mix3(mid, hor, (f - 0.5) * 2));
      }
      // brighter sky → deeper scrim, so paper-white text keeps its contrast at noon
      const lum = (c: RGB) => (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255;
      const bright = Math.max(lum(mid), lum(hor));
      if (scrimRef.current) scrimRef.current.style.opacity = String(0.6 + 0.4 * Math.min(1, bright * 1.4));
      cl = rgb(palette.cloudLight);
      cs = rgb(palette.cloudShade);
      leafLit = mix3(cl, [168, 214, 172], 0.6);
      leafShade = mix3(cs, [78, 140, 112], 0.55);
      bloomLit = mix3(cl, [255, 190, 208], 0.62);
      bloomShade = mix3(cs, [196, 112, 160], 0.55);
      // pink · lilac · butter · coral (the orange cosmos) · red · daisy white · cornflower blue
      const BLOOMS: RGB[] = [[255, 190, 208], [214, 190, 255], [255, 232, 150], [255, 150, 96], [238, 112, 118], [252, 250, 240], [110, 146, 240]];
      const LEAVES: RGB[] = [[168, 214, 172], [196, 208, 130], [150, 200, 200], [246, 238, 214], [168, 132, 98], [96, 150, 96]];
      // the light the garden stands in: white at midday, the horizon's warm colour when the sun is low, dim and blue at
      // night. Everything in the garden (leaves, flowers, island rock, the creatures) is multiplied by it, so nothing
      // looks pasted onto the sky at dawn or after dark
      const alt = m.altitude;
      const night = 1 - smooth(-10, 1, alt);
      const golden = smooth(-6, 2, alt) * (1 - smooth(10, 28, alt));
      const peak = Math.max(1, ...hor);
      const warm: RGB = [hor[0] * (255 / peak), hor[1] * (255 / peak), hor[2] * (255 / peak)];
      let light = mix3([255, 255, 255], warm, golden * 0.55);
      light = mix3(light, [46, 58, 112], night * 0.86);
      const lit = (c: RGB): RGB => [(c[0] * light[0]) / 255, (c[1] * light[1]) / 255, (c[2] * light[2]) / 255];
      bloomLitV = BLOOMS.map((c) => lit(mix3(cl, c, 0.62)));
      bloomShadeV = BLOOMS.map((c) => lit(mix3(cs, [c[0] * 0.78, c[1] * 0.55, c[2] * 0.68], 0.55)));
      leafLitV = LEAVES.map((c) => lit(mix3(cl, c, 0.6)));
      leafShadeV = LEAVES.map((c) => lit(mix3(cs, [c[0] * 0.5, c[1] * 0.7, c[2] * 0.6], 0.55)));
      wing = lit(mix3(cl, [172, 214, 140], 0.62));
      wingEdge = lit(mix3(cl, [240, 208, 112], 0.7));
      stars = Math.max(0, Math.min(1, (-m.altitude - 3) / 9));
      // flowers open with the sun and close as it goes
      open = smooth(-5, 10, m.altitude);
      altitude = m.altitude;
      // the paper on the reading page is tinted by the hour
      document.documentElement.style.setProperty('--sky-tint', palette.mid);
      document.documentElement.style.setProperty('--sky-tint-2', palette.horizon);
      const dusk = 1 - smooth(-9, 3, m.altitude);
      document.documentElement.toggleAttribute('data-night', dusk > 0.6);
      // the islands' rock, lit and in shadow: earthy, like crags hanging in cloud, warm in the light and cool in the shade
      const tints: [RGB, RGB][] = [
        [[226, 186, 146], [120, 86, 80]], // sandstone
        [[214, 168, 136], [110, 76, 74]], // clay
        [[214, 210, 198], [116, 118, 130]], // grey stone: arches, gates, the sundial
        [[232, 200, 150], [138, 104, 78]], // ochre
        [[206, 176, 160], [104, 84, 92]], // dusk rock
        [[200, 186, 160], [96, 92, 84]], // umber
      ];
      islandLit = tints.map(([l]) => lit(mix3(l, cl, 0.15)));
      islandShade = tints.map(([, shade]) => lit(mix3(shade, cs, 0.2)));
    };

    const resize = () => {
      PIXEL = basePixel() + (coarsened ? 1 : 0);
      w = Math.ceil(window.innerWidth / PIXEL);
      h = Math.ceil(window.innerHeight / PIXEL);
      canvas.width = w;
      canvas.height = h;
      gcanvas.width = w;
      gcanvas.height = h;
      img = ctx.createImageData(w, h);
      cloudMask = new Uint8Array(w * h);
      over = new Uint8ClampedArray(w * h * 4);
    };

    const draw = (now: number) => {
      if (!img) return;
      const data = img.data;
      const t = reduced ? 0 : (now - t0) / 1000;
      const drift = t * 0.012 + seed;
      const aspect = w / h;

      // garden coverage for this frame; reduced motion gets full-grown, windless plants
      let gd: Uint8ClampedArray | null = null;
      if (gctx) {
        drawGarden(gctx, plants, w, h, reduced ? 1e6 : t, t, open, reduced);
        gd = gctx.getImageData(0, 0, w, h).data;
      }

      let i = 0;
      for (let y = 0; y < h; y++) {
        const fy = y / (h - 1);
        // horizon sits low: the sky is mostly the gradient above it
        const g = Math.min(1, fy / 0.92) * (ramp.length - 1);
        for (let x = 0; x < w; x++) {
          const bayer = BAYER[(y & 7) * 8 + (x & 7)];
          // sky: dither between the two nearest ramp steps
          const gi = Math.min(ramp.length - 2, Math.floor(g));
          const step = g - gi > bayer ? gi + 1 : gi;
          let c = ramp[step];
          let isCloud = 0;
          let gc: RGB | null = null;

          // clouds: fbm drifting sideways, thicker toward the middle of the screen
          const nx = (x / w) * aspect * 1.5 + drift;
          const ny = fy * 2.4;
          const d = fbm(nx, ny + seed * 0.1);
          const band = 1 - Math.abs(fy - 0.5) * 0.5;
          const dens = d * band;
          if (dens + (bayer - 0.5) * 0.07 > 0.47) {
            // lit from above-left: compare with a nudged sample for a shaded underside
            const lit = fbm(nx - 0.05, ny - 0.09 + seed * 0.1) * band;
            c = lit + (bayer - 0.5) * 0.08 > dens ? cl : cs;
            if (dens > 0.58 && c === cs && bayer > 0.4) c = cl;
            isCloud = 1;
          } else if (stars > 0 && hash(x, y + 977) > 0.992 - stars * 0.006) {
            const tw = reduced ? 1 : 0.55 + 0.45 * Math.sin(t * 1.3 + x * 7.1 + y * 3.7);
            if (tw * stars > bayer * 0.9) c = cl;
          }

          // garden, on top: dithered coverage, lit from the same direction as the clouds
          if (gd) {
            const p = (y * w + x) * 4;
            const a = gd[p + 3];
            if (a > 20 && a / 255 + (bayer - 0.5) * 0.45 > 0.5) {
              const ul = x > 0 && y > 0 ? gd[((y - 1) * w + x - 1) * 4 + 3] : 0;
              const lr = x < w - 1 && y < h - 1 ? gd[((y + 1) * w + x + 1) * 4 + 3] : 0;
              const litEdge = ul < 110;
              const shadeEdge = !litEdge && lr < 110;
              if (gd[p] < 6 && gd[p + 1] < 6 && gd[p + 2] < 6) {
                // a gate onto another hour: the night with its stars by day, a clear day sky by night
                if (stars < 0.5) {
                  const f = Math.min(1, Math.max(0, (y % 64) / 64));
                  gc = f + (bayer - 0.5) * 0.6 > 0.5 ? PORTAL_NIGHT[1] : PORTAL_NIGHT[0];
                  if (hash(x, y + 311) > 0.965) gc = PORTAL_STAR;
                } else {
                  gc = fy + (bayer - 0.5) * 0.5 > 0.45 ? PORTAL_DAY[1] : PORTAL_DAY[0];
                }
              } else if (gd[p + 2] >= 120 && gd[p] < 90 && gd[p + 1] < 90) {
                // island rock (or its water, tint 7: plain cloud), lit to dark by the level in the blue channel
                const under = Math.min(1, Math.max(0, (255 - gd[p + 2]) / 105));
                const tint = Math.round(gd[p] / 12);
                const dark = bayer < under * 0.95 || (shadeEdge && under > 0.3);
                gc = tint >= 6 ? (dark ? cs : cl) : dark ? islandShade[tint] : islandLit[tint];
              } else {
                // on a plant the blue channel says how much of it is in shade: the far half of a leaf, a petal behind
                const shadeAmt = gd[p + 2] / 90;
                const bloom = gd[p + 1] > gd[p];
                const shaded = shadeEdge || bayer < shadeAmt * 0.92 || (!litEdge && bayer > 0.86);
                if (bloom) {
                  // the level in the green channel is the flower's colour
                  const v = Math.min(6, Math.max(0, Math.round((255 - gd[p + 1]) / 40)));
                  gc = shaded ? bloomShadeV[v] : bloomLitV[v];
                } else {
                  const v = Math.min(5, Math.max(0, Math.round((255 - gd[p]) / 50)));
                  gc = shaded ? leafShadeV[v] : leafLitV[v];
                }
              }
            }
          }

          cloudMask[i >> 2] = isCloud;
          if (gc) {
            over[i] = gc[0];
            over[i + 1] = gc[1];
            over[i + 2] = gc[2];
            over[i + 3] = 255;
          } else over[i + 3] = 0;
          data[i++] = c[0];
          data[i++] = c[1];
          data[i++] = c[2];
          data[i++] = 255;
        }
      }
      // ── the surreal: a glass ball holding the clouds upside down
      const skyAt = (sx: number, sy: number, bayer: number): RGB => {
        const fy = Math.min(1, Math.max(0, sy / (h - 1)));
        const gg = Math.min(1, fy / 0.92) * (ramp.length - 1);
        const gi = Math.min(ramp.length - 2, Math.floor(gg));
        let c = ramp[gg - gi > bayer ? gi + 1 : gi];
        const nx = (sx / w) * aspect * 1.5 + drift;
        const ny = fy * 2.4;
        const band = 1 - Math.abs(fy - 0.5) * 0.5;
        const dens = fbm(nx, ny + seed * 0.1) * band;
        if (dens + (bayer - 0.5) * 0.07 > 0.47) {
          const lit = fbm(nx - 0.05, ny - 0.09 + seed * 0.1) * band;
          c = lit + (bayer - 0.5) * 0.08 > dens ? cl : cs;
        }
        return c;
      };
      const orb = orbPose(w, h, t, reduced);
      if (orb.x > -orb.r * 3 && orb.x < w + orb.r * 3) {
        // the ball: the sky behind it seen through the glass, turned upside down and drawn in, a dark rim, a glint
        const r = orb.r;
        for (let y = Math.max(0, Math.floor(orb.y - r)); y <= Math.min(h - 1, orb.y + r); y++) {
          for (let x = Math.max(0, Math.floor(orb.x - r)); x <= Math.min(w - 1, orb.x + r); x++) {
            const dx = (x - orb.x) / r;
            const dy = (y - orb.y) / r;
            const d = dx * dx + dy * dy;
            if (d > 1) continue;
            const bayer = BAYER[(y & 7) * 8 + (x & 7)];
            const z = Math.sqrt(1 - d);
            const pull = 2.6 * (1.15 - z * 0.3);
            let c = skyAt(orb.x - dx * r * pull, orb.y - dy * r * pull, bayer);
            if (d > 0.8 && bayer < (d - 0.8) * 4) c = cs;
            if (d > 0.93 && bayer > 0.5) c = cl;
            const gx = dx + 0.42;
            const gy = dy + 0.45;
            if (gx * gx + gy * gy < 0.03) c = [255, 255, 250];
            const q = (y * w + x) * 4;
            data[q] = c[0];
            data[q + 1] = c[1];
            data[q + 2] = c[2];
            cloudMask[q >> 2] = 0;
          }
        }
      }

      // the clouds' rgb split, then the garden over it, crisp
      rgbSplitClouds(data, cloudMask, w, h, t);
      for (let q = 0; q < over.length; q += 4) {
        if (!over[q + 3]) continue;
        data[q] = over[q];
        data[q + 1] = over[q + 1];
        data[q + 2] = over[q + 2];
      }
      // the small residents, written straight onto the frame
      if (!reduced) {
        let snail = null;
        for (const p of plants) {
          if (p.species !== 'island') continue;
          const pose = islandPose(p, w, h, t, false);
          if (pose && pose.cx > pose.W && pose.cx < w - pose.W && pose.cy > 0 && pose.cy < h) {
            snail = { x: pose.cx, y: pose.cy, W: pose.W };
            break;
          }
        }
        paintCreatures(
          data,
          w,
          h,
          t,
          altitude,
          { light: cl, shade: cs, pink: bloomLit, pinkShade: bloomShade, glow, wing, wingEdge },
          snail,
        );
      }
      if (fx !== 'none') applySkyFx(fx, data, w, h, t);
      ctx.putImageData(img, 0, 0);
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 1000 / FPS) return;
      last = now;
      const t = performance.now();
      draw(now);
      // too slow to hold the frame rate: coarsen the grid once rather than stutter
      if (!coarsened && performance.now() - t > 90 && ++slow > 4) {
        coarsened = true;
        resize();
      }
    };

    resize();
    refreshPalette();
    draw(performance.now());
    if (!reduced) raf = requestAnimationFrame(loop);

    getHere({ ask: false })
      .then((here) => {
        if (here) {
          where = { latitude: here.latitude, longitude: here.longitude };
          refreshPalette();
          if (reduced) draw(performance.now());
        }
      })
      .catch(() => {});

    const replant = () => {
      loadGarden(false);
      if (reduced) draw(performance.now());
    };
    // TEMP: the time-of-day switcher below pins the sky to a chosen hour (null = live)
    const onSky = (e: Event) => {
      // detail: { altitude, morning } pins the sun; null goes back to the real sky
      const v = (e as CustomEvent<{ altitude: number; morning: boolean } | null>).detail;
      forced = v ? { altitude: v.altitude, morning: v.morning } : null;
      refreshPalette();
      if (reduced) draw(performance.now());
    };
    // dev only: the time switcher drives this; production never listens
    const onFx = () => {
      fx = readSkyFx();
      draw(performance.now());
    };
    if (process.env.NODE_ENV !== 'production') {
      window.addEventListener('sg:sky', onSky);
      window.addEventListener('sg:fx', onFx);
    }
    window.addEventListener('sg:drew', replant);
    window.addEventListener('storage', replant);
    const minute = window.setInterval(() => {
      loadGarden(false);
      refreshPalette();
      if (reduced) draw(performance.now());
    }, 60_000);
    const onResize = () => {
      resize();
      if (reduced) draw(performance.now());
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(minute);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('sg:drew', replant);
      if (process.env.NODE_ENV !== 'production') {
        window.removeEventListener('sg:sky', onSky);
        window.removeEventListener('sg:fx', onFx);
      }
      window.removeEventListener('storage', replant);
    };
  }, []);

  return (
    <>
      {TimeSwitch && !bare && <TimeSwitch />}
      <canvas
        ref={ref}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }}
      />
      {/* a light vignette, deeper when the sky is bright */}
      <div
        ref={scrimRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 70% at 50% 40%, rgba(14,20,11,.16) 0%, rgba(14,20,11,.06) 60%, rgba(14,20,11,.24) 100%)',
        }}
      />
    </>
  );
}
