/**
 * Post-effects for the sky canvas, run on the finished frame (clouds, garden and
 * creatures together) just before it is put on screen.
 *
 * EXPERIMENTAL. Picked with the dev-only fx button beside the time switch and kept
 * in localStorage as `sg-fx`; production never reads it, so the live sky is untouched.
 *
 * All of them work on the small canvas (one value per dither dot), so a shift of
 * one pixel is one chunky square on screen. They move slowly, in step with the
 * clouds, and none of them flicker.
 */

export const SKY_FX = ['none', 'rgb split', 'aberration', 'shear', 'pixel sort'] as const;
export type SkyFx = (typeof SKY_FX)[number];

let scratch: Uint8ClampedArray | null = null;
function copyOf(data: Uint8ClampedArray): Uint8ClampedArray {
  if (!scratch || scratch.length !== data.length) scratch = new Uint8ClampedArray(data.length);
  scratch.set(data);
  return scratch;
}

const lum = (d: Uint8ClampedArray, p: number) => d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11;

/** Red pulled one way and blue the other, the same everywhere, breathing slowly between one and three dots. */
function rgbSplit(data: Uint8ClampedArray, w: number, h: number, t: number) {
  const src = copyOf(data);
  const k = Math.round(2 + Math.sin(t * 0.35) * 1.2);
  const ky = Math.round(Math.sin(t * 0.21) * 0.8);
  for (let y = 0; y < h; y++) {
    const yr = Math.min(h - 1, Math.max(0, y - ky));
    const yb = Math.min(h - 1, Math.max(0, y + ky));
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const xr = Math.min(w - 1, Math.max(0, x - k));
      const xb = Math.min(w - 1, Math.max(0, x + k));
      data[p] = src[(yr * w + xr) * 4];
      data[p + 2] = src[(yb * w + xb) * 4 + 2];
    }
  }
}

/**
 * The rgb split, on the clouds only: red pulled one way and blue the other wherever a cloud is, so each cloud gets a
 * red fringe on one side and a blue one on the other, while the open sky between stays clean. This one is not an
 * experiment: it is the live sky's look. `cloud` marks the cloud pixels (1) of the frame.
 */
export function rgbSplitClouds(data: Uint8ClampedArray, cloud: Uint8Array, w: number, h: number, t: number) {
  const src = copyOf(data);
  const k = Math.round(2 + Math.sin(t * 0.35) * 1.2);
  const ky = Math.round(Math.sin(t * 0.21) * 0.8);
  for (let y = 0; y < h; y++) {
    const yr = Math.min(h - 1, Math.max(0, y - ky));
    const yb = Math.min(h - 1, Math.max(0, y + ky));
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const ir = yr * w + Math.min(w - 1, Math.max(0, x - k));
      const ib = yb * w + Math.min(w - 1, Math.max(0, x + k));
      if (cloud[i] || cloud[ir]) data[i * 4] = src[ir * 4];
      if (cloud[i] || cloud[ib]) data[i * 4 + 2] = src[ib * 4 + 2];
    }
  }
}

/** A lens fringe: nothing at the centre, red and blue drifting apart toward the edges, as through old glass. */
function aberration(data: Uint8ClampedArray, w: number, h: number, t: number) {
  const src = copyOf(data);
  const cx = w / 2;
  const cy = h * 0.45;
  const r2max = cx * cx + cy * cy;
  const strength = 7 + Math.sin(t * 0.25) * 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const f = ((dx * dx + dy * dy) / r2max) * strength;
      const len = Math.hypot(dx, dy) || 1;
      const ox = (dx / len) * f;
      const oy = (dy / len) * f;
      const p = (y * w + x) * 4;
      const xr = Math.min(w - 1, Math.max(0, Math.round(x + ox)));
      const yr = Math.min(h - 1, Math.max(0, Math.round(y + oy)));
      const xb = Math.min(w - 1, Math.max(0, Math.round(x - ox)));
      const yb = Math.min(h - 1, Math.max(0, Math.round(y - oy)));
      data[p] = src[(yr * w + xr) * 4];
      data[p + 2] = src[(yb * w + xb) * 4 + 2];
    }
  }
}

/** Rows slide sideways: a long slow wave like heat over a road, with now and then a band that slips further. */
function shear(data: Uint8ClampedArray, w: number, h: number, t: number) {
  const src = copyOf(data);
  // one slipping band at a time, wandering down the screen
  const bandY = ((t * 9) % (h * 1.6)) - h * 0.3;
  const bandH = Math.max(6, h * 0.05);
  for (let y = 0; y < h; y++) {
    let off = Math.sin(y * 0.045 + t * 0.7) * 2.2 + Math.sin(y * 0.013 - t * 0.3) * 1.5;
    const inBand = Math.abs(y - bandY) < bandH;
    if (inBand) off += 9 * Math.cos(((y - bandY) / bandH) * (Math.PI / 2));
    const o = Math.round(off);
    if (o === 0) continue;
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const sx = (((x - o) % w) + w) % w;
      const p = row + x * 4;
      const s = row + sx * 4;
      data[p] = src[s];
      data[p + 1] = src[s + 1];
      data[p + 2] = src[s + 2];
    }
  }
}

/**
 * Pixel sort, vertical: in a band of columns that drifts across the sky, every run of
 * bright dots (the lit tops of clouds, petals) is sorted by brightness, so the light
 * pools at the bottom of each run and the clouds look like they are melting downward.
 */
function pixelSort(data: Uint8ClampedArray, w: number, h: number, t: number) {
  const centre = ((t * 4) % (w * 1.5)) - w * 0.25;
  const half = w * 0.22;
  const threshold = 150;
  const run: { l: number; r: number; g: number; b: number }[] = [];
  const flush = (x: number, end: number) => {
    if (run.length > 2) {
      run.sort((a, b) => a.l - b.l);
      const start = end - run.length;
      for (let i = 0; i < run.length; i++) {
        const p = ((start + i) * w + x) * 4;
        data[p] = run[i].r;
        data[p + 1] = run[i].g;
        data[p + 2] = run[i].b;
      }
    }
    run.length = 0;
  };
  for (let x = 0; x < w; x++) {
    const d = Math.abs(x - centre);
    if (d > half) continue;
    // ragged edges: the band thins toward its sides instead of stopping on a line
    const keep = 1 - d / half;
    if (((x * 2654435761) >>> 0) / 4294967295 > keep * 1.4) continue;
    // and a cap on run length, longest in the middle of the band
    const maxRun = 6 + Math.round(keep * 40);
    for (let y = 0; y < h; y++) {
      const p = (y * w + x) * 4;
      const l = lum(data, p);
      if (l > threshold && run.length < maxRun) run.push({ l, r: data[p], g: data[p + 1], b: data[p + 2] });
      else flush(x, y);
    }
    flush(x, h);
  }
}

export function applySkyFx(fx: SkyFx, data: Uint8ClampedArray, w: number, h: number, t: number) {
  switch (fx) {
    case 'rgb split':
      return rgbSplit(data, w, h, t);
    case 'aberration':
      return aberration(data, w, h, t);
    case 'shear':
      return shear(data, w, h, t);
    case 'pixel sort':
      return pixelSort(data, w, h, t);
    default:
      return;
  }
}

/** Dev only: the effect the fx button last picked. */
export function readSkyFx(): SkyFx {
  if (process.env.NODE_ENV === 'production') return 'none';
  try {
    // the sky lab pins each panel with ?fx=; otherwise the fx button's last pick
    const v = new URLSearchParams(window.location.search).get('fx') ?? localStorage.getItem('sg-fx');
    return (SKY_FX as readonly string[]).includes(v ?? '') ? (v as SkyFx) : 'none';
  } catch {
    return 'none';
  }
}
