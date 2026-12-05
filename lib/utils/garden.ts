/**
 * The garden that grows in the sky.
 *
 * Pure canvas drawing and plant data — no React, no storage reads. SkyBackground
 * owns the canvas and turns what is drawn here into dithered cloud: this file
 * paints coverage only, in two channels so the compositor knows what it is
 * looking at:
 *
 *   red   → leaf, stem, trunk  (tinted soft green in the sky)
 *   green → flower, bell, fruit (tinted soft pink in the sky)
 *
 * Everything is measured in canvas pixels of the dither grid, so a plant is the
 * same number of dots wherever it grows. Positions are fractions of the
 * viewport so the garden re-flows on resize.
 */

export type Species =
  | 'flower' | 'fern' | 'tree' | 'bell' | 'reed' | 'thistle' | 'vine' | 'island'
  // from the photographs: a coneflower, a lavender spike, a pair of toadstools, hanging moss
  | 'coneflower' | 'lavender' | 'mushroom' | 'moss'
  // from the meadow photograph: blue cornflowers among the daisies
  | 'cornflower'
  // a messier meadow: bushes, yarrow, poppies, branching asters; and from the top, wisteria and trailing ivy
  | 'shrub' | 'umbel' | 'poppy' | 'aster' | 'wisteria' | 'ivy';

/** What an island carries on its back. */
export type Flora = 'tree' | 'gate' | 'sundial' | 'flower' | 'arch';

export interface Plant {
  id: string;
  species: Species;
  /** 0..1 across the width. */
  x: number;
  /** +1 grows up from the bottom edge, −1 hangs down from the top. */
  dir: 1 | -1;
  /** Fully grown height as a fraction of the viewport height. */
  height: number;
  /** Sideways lean at the tip, as a fraction of height (signed). */
  lean: number;
  /** Sway phase, radians. */
  phase: number;
  /** Seconds after mount before this one starts growing. */
  delay: number;
  /** Seconds from seed to full height. */
  duration: number;
  /** 0..1 of full height this plant has reached in real life (age-based). */
  maturity: number;
  /** Islands only: top of the island as a fraction of viewport height. */
  y?: number;
  /** Islands only: what grows on it. */
  flora?: Flora;
  /** Islands only: index into ISLAND_TINTS (0–5); 7 is plain cloud. */
  tint?: number;
  /** Flower colour: 0 pink · 1 lilac · 2 butter · 3 coral · 4 red · 5 white · 6 cornflower blue. */
  hue?: number;
  /** How big the flower head is against the plant (1 normal); the close-up foreground flowers have big ones. */
  bloom?: number;
  /** Leaf colour: 0 fresh · 1 moss · 2 sage · 3 cream · 4 woody brown · 5 deep green. */
  leafHue?: number;
}

// A colour is a level in its channel. The red channel carries leaves (255 fresh, 205 moss, 155 sage, 105 cream, 55 woody brown, 10 deep green) and the
// green channel carries flowers (255 pink, 215 lilac, 175 butter, 135 coral, 95 red, 55 white, 15 blue). SkyBackground reads the level back.
const LEAFS = ['rgb(255,0,0)', 'rgb(205,0,0)', 'rgb(155,0,0)', 'rgb(105,0,0)', 'rgb(55,0,0)', 'rgb(10,0,0)'];
const FLOWERS = ['rgb(0,255,0)', 'rgb(0,215,0)', 'rgb(0,175,0)', 'rgb(0,135,0)', 'rgb(0,95,0)', 'rgb(0,55,0)', 'rgb(0,15,0)'];

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Small deterministic RNG so a garden grows the same way every time. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The undergrowth: a dense, low fringe along the bottom edge (grasses, small flowers,
 * toadstools) and hanging growth in the two top corners. Short enough that it can
 * run under the middle of the screen without crowding what sits there, and it is
 * never culled as your own garden fills, so the sky always looks abundant.
 */
export function undergrowth(): Plant[] {
  const r = rng(31);
  const out: Plant[] = [];
  const pickFrom = <T,>(list: [T, number, number][]) => {
    const total = list.reduce((n, g) => n + g[1], 0);
    let k = r() * total;
    for (const g of list) if ((k -= g[1]) < 0) return g;
    return list[0];
  };
  // where the card sits the meadow stays lower; toward the sides it can run wild
  const roomAt = (x: number) => 0.6 + Math.abs(x - 0.5) * 2 * 0.7;
  // the meadow's colours, after the photograph: mostly white daisies and orange cosmos, some pink, a little else
  const MEADOW = [5, 5, 5, 5, 3, 3, 3, 0, 0, 1, 2, 4];
  const hueFor = (species: Species) =>
    species === 'cornflower' ? 6
    : species === 'coneflower' ? [0, 1, 3][Math.floor(r() * 3)]
    : species === 'poppy' ? [4, 4, 3, 5][Math.floor(r() * 4)]
    : species === 'umbel' ? [5, 5, 2, 0][Math.floor(r() * 4)]
    : species === 'aster' ? [1, 1, 5, 0, 6][Math.floor(r() * 5)]
    : species === 'shrub' ? [5, 0, 1, 2, 3][Math.floor(r() * 5)]
    : MEADOW[Math.floor(r() * MEADOW.length)];

  // the back row: bushes of different sizes, unevenly spaced, some in pairs, behind everything else
  let sx = r() * 0.05;
  for (let i = 0; sx < 1.02; i++) {
    const room = roomAt(sx);
    out.push({
      id: `shrub-${i}`,
      species: 'shrub',
      x: sx,
      dir: 1,
      height: (0.04 + Math.pow(r(), 1.4) * 0.11) * room,
      lean: (r() - 0.5) * 0.4,
      phase: r() * Math.PI * 2,
      delay: 0.3 + r() * 3,
      duration: 6 + r() * 5,
      maturity: 1,
      hue: r() < 0.6 ? hueFor('shrub') : undefined,
      leafHue: [0, 1, 2, 5, 5][Math.floor(r() * 5)],
    });
    sx += r() < 0.3 ? 0.02 + r() * 0.03 : 0.06 + r() * 0.1;
  }

  // grass everywhere, so a gap between flowers is never bare
  for (let i = 0; i < 46; i++) {
    const x = (i + r()) / 46;
    out.push({
      id: `grass-${i}`,
      species: 'reed',
      x,
      dir: 1,
      height: (0.03 + r() * 0.08) * roomAt(x),
      lean: (r() - 0.5) * 0.9,
      phase: r() * Math.PI * 2,
      delay: 0.5 + r() * 4,
      duration: 5 + r() * 5,
      maturity: 1,
      hue: 2,
      leafHue: [0, 1, 2, 5][Math.floor(r() * 4)],
    });
  }

  // the flowers: dropped in clumps and drifts rather than in a row, every height from ankle-high to a straggler
  // that stands well above the rest
  const ground: [Species, number, number][] = [
    // species, weight, typical height (fraction of the viewport)
    ['flower', 9, 0.13],
    ['cornflower', 4, 0.12],
    ['coneflower', 3, 0.14],
    ['lavender', 3, 0.13],
    ['fern', 3, 0.1],
    ['bell', 2, 0.11],
    ['thistle', 1.5, 0.12],
    ['umbel', 3, 0.15],
    ['poppy', 3, 0.13],
    ['aster', 3, 0.12],
    ['mushroom', 0.8, 0.04],
  ];
  let x = r();
  for (let i = 0; i < 120; i++) {
    // mostly stay near the last one (a clump), sometimes jump somewhere new (a new drift)
    x = r() < 0.62 ? x + (r() - 0.5) * 0.05 : r();
    x = Math.min(1.01, Math.max(-0.01, x));
    const [species, , typ] = pickFrom(ground);
    const straggler = r() < 0.08 && Math.abs(x - 0.5) > 0.18;
    const height = typ * (0.25 + Math.pow(r(), 1.6) * 1.05) * roomAt(x) * (straggler ? 1.8 : 1);
    out.push({
      id: `under-${i}`,
      species,
      x,
      dir: 1,
      height,
      lean: (r() - 0.5) * (0.6 + r() * 0.8),
      phase: r() * Math.PI * 2,
      delay: 0.5 + r() * 5,
      duration: 5 + r() * 5,
      maturity: 1,
      hue: hueFor(species),
      leafHue: [0, 1, 2, 5][Math.floor(r() * 4)],
      bloom: 0.8 + r() * 0.5,
    });
  }

  // the foreground: big things right up close, as if the meadow came up to the lens; tall and tangled at the
  // corners, low across the middle where the card sits, never evenly spaced
  const near: [Species, number, number, number][] = [
    ['shrub', 0.0, 0.17, 5],
    ['flower', 0.035, 0.44, 5],
    ['umbel', 0.07, 0.36, 5],
    ['poppy', 0.12, 0.27, 4],
    ['flower', 0.135, 0.19, 3],
    ['cornflower', 0.19, 0.25, 6],
    ['aster', 0.23, 0.16, 1],
    ['flower', 0.33, 0.1, 5],
    ['poppy', 0.4, 0.07, 3],
    ['cornflower', 0.53, 0.06, 6],
    ['flower', 0.6, 0.09, 5],
    ['aster', 0.7, 0.13, 0],
    ['flower', 0.76, 0.24, 3],
    ['poppy', 0.8, 0.31, 4],
    ['umbel', 0.86, 0.22, 2],
    ['flower', 0.895, 0.38, 5],
    ['shrub', 0.965, 0.15, 0],
    ['cornflower', 0.985, 0.33, 6],
  ];
  near.forEach(([species, nx, height, hue], i) => {
    out.push({
      id: `near-${i}`,
      species,
      x: nx + (r() - 0.5) * 0.02,
      dir: 1,
      height: height * (0.8 + r() * 0.4),
      lean: (nx < 0.5 ? 1 : -1) * (0.05 + r() * 0.35) + (r() - 0.5) * 0.15,
      phase: r() * Math.PI * 2,
      delay: 1 + r() * 4,
      duration: 6 + r() * 4,
      maturity: 1,
      hue,
      leafHue: [0, 5, 1][Math.floor(r() * 3)],
      bloom: species === 'shrub' ? 1 : 1.4 + Math.min(1, height * 2) * 0.6 + (r() - 0.5) * 0.4,
    });
  });

  // hanging from the top corners: moss, vines, wisteria, trailing ivy and upside-down ferns and bells, every length
  // from a short tuft to a long trail, crowded at the corners and thinning toward the middle
  const hang: [Species, number, number][] = [
    ['moss', 3, 1],
    ['vine', 1.5, 1],
    ['fern', 1.5, 1],
    ['bell', 1, 1],
    ['wisteria', 2.5, 1],
    ['ivy', 3, 1],
  ];
  for (let i = 0; i < 26; i++) {
    const left = i % 2 === 0;
    const reach = 0.18 + r() * 0.12;
    const d = Math.pow(r(), 1.5) * reach;
    const hx = left ? d : 1 - d;
    const edge = 1 - d / reach;
    const [species] = pickFrom(hang);
    out.push({
      id: `hang-${i}`,
      species,
      x: hx,
      dir: -1,
      height: (0.03 + Math.pow(r(), 1.3) * 0.28) * (0.45 + edge * 0.75),
      lean: (r() - 0.5) * 0.5,
      phase: r() * Math.PI * 2,
      delay: 1 + r() * 6,
      duration: 6 + r() * 6,
      maturity: 1,
      hue: species === 'wisteria' ? [1, 1, 5, 0][Math.floor(r() * 4)] : Math.floor(r() * 5),
      leafHue: [1, 2, 5, 0][Math.floor(r() * 4)],
    });
  }
  return out;
}

/**
 * The wild garden every sky starts with. Plants hug the sides, top and bottom,
 * so the middle of the screen — where the calendar card, the paper sheet and the
 * onboarding frame sit — stays open sky.
 */
export function ambientPlants(): Plant[] {
  const r = rng(7);
  // [species, x, height, dir, flower colour, leaf colour]
  const spec: [Species, number, number, 1 | -1, number?, number?][] = [
    ['flower', 0.06, 0.34, 1, 5],
    ['coneflower', 0.2, 0.3, 1, 0],
    ['fern', 0.15, 0.27, 1],
    ['moss', 0.08, 0.3, -1, 0, 1],
    ['tree', 0.92, 0.3, 1],
    ['lavender', 0.78, 0.3, 1, 1],
    ['mushroom', 0.04, 0.08, 1],
    ['bell', 0.83, 0.33, 1],
    ['coneflower', 0.94, 0.22, 1, 3],
    ['reed', 0.975, 0.25, 1],
    ['moss', 0.9, 0.24, -1, 0, 2],
    ['thistle', 0.25, 0.2, 1],
    ['lavender', 0.11, 0.24, 1, 1],
    ['vine', 0.035, 0.4, -1],
    ['mushroom', 0.88, 0.065, 1],
    ['fern', 0.9, 0.24, -1],
    ['coneflower', 0.31, 0.16, 1, 2],
    ['bell', 0.13, 0.22, -1],
    ['flower', 0.71, 0.15, 1, 2],
    ['flower', 0.31, 0.12, 1, 3],
    ['wisteria', 0.15, 0.32, -1, 1, 1],
    ['ivy', 0.96, 0.38, -1, 0, 5],
    ['shrub', 0.17, 0.12, 1, 5, 5],
    ['umbel', 0.26, 0.2, 1, 5],
    ['poppy', 0.73, 0.17, 1, 4],
    ['shrub', 0.85, 0.15, 1, 0, 1],
    ['ivy', 0.06, 0.2, -1, 0, 1],
  ];
  const wild: Plant[] = spec.map(([species, x, height, dir], i) => ({
    id: `wild-${i}`,
    species,
    x,
    dir,
    height,
    lean: (r() - 0.5) * 0.5,
    phase: r() * Math.PI * 2,
    delay: i * 0.45,
    duration: 9 + r() * 6,
    maturity: 1,
    hue: spec[i][4],
    leafHue: spec[i][5],
  }));
  const island = (id: string, x: number, y: number, size: number, flora: Flora, delay: number, tint: number): Plant => ({
    id,
    species: 'island',
    x,
    y,
    flora,
    tint,
    dir: 1,
    height: size,
    lean: 0,
    phase: r() * Math.PI * 2,
    delay,
    duration: 14,
    maturity: 1,
  });
  // the first island leads the list so it is always kept; the rest go as your garden fills
  return [
    island('wild-island-0', 0.62, 0.17, 0.36, 'arch', 14, 4),
    ...wild.slice(0, 6),
    island('wild-island-1', 0.22, 0.7, 0.18, 'tree', 40, 5),
    island('wild-island-2', 0.8, 0.45, 0.1, 'flower', 85, 3),
    ...wild.slice(6),
  ];
}

/* ── the garden that is yours ──────────────────────────────────────────────
 *
 * One plant per day you drew a card. Nothing new is stored: the draws are the
 * `card-YYYY-MM-DD` / `reversed-YYYY-MM-DD` keys the app already keeps, and the
 * plants are derived from them each time, so the same history always grows the
 * same garden. Nothing here leaves the device.
 *
 *   suit    → species   cups: bells · wands: ferns and vines · swords: thistle
 *                       and reeds · pentacles: fruiting trees · major: tall flowers
 *   rank    → height    court cards stand tallest
 *   age     → maturity  real days since the draw; a seedling today, grown by ~30 days
 *   upright → grows up from below; reversed → hangs down from above
 */

export interface Draw {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  cardId: string;
  reversed: boolean;
}

/** Every drawn day on this device, oldest first. Empty during SSR or when storage is blocked. */
export function readDraws(): Draw[] {
  const out: Draw[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const m = key ? /^card-(\d{4}-\d{2}-\d{2})$/.exec(key) : null;
      if (!m || !key) continue;
      const cardId = localStorage.getItem(key);
      if (!cardId) continue;
      out.push({ date: m[1], cardId, reversed: localStorage.getItem(`reversed-${m[1]}`) === 'true' });
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

const COURT: Record<string, number> = { page: 11, knight: 12, queen: 13, king: 14, ace: 1 };

/** "cups-ace" → ['cups', 1]; "major-12" → ['major', 12]. Unknown ids fall back to a flower. */
function parseCard(id: string): [string, number] {
  const [suit, rank] = id.split('-');
  const n = COURT[rank] ?? Number(rank);
  return [suit, Number.isFinite(n) ? n : 5];
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

const GOLDEN = 0.6180339887;

/**
 * @param nowMs the current time, for age; passed in so the garden is testable.
 * At most the most recent 40 days are planted, so a long history thins into the
 * past rather than choking the sky.
 */
export function plantsFromHistory(draws: Draw[], nowMs: number): Plant[] {
  const today = Math.floor(nowMs / 86_400_000);
  return draws.slice(-40).map((d) => {
    const [suit, rank] = parseCard(d.cardId);
    const day = dayNumber(d.date);
    const r = rng(day * 131 + rank * 7 + suit.length);

    let species: Species = 'flower';
    if (suit === 'cups') species = rank % 3 === 0 ? 'lavender' : 'bell';
    else if (suit === 'wands') species = rank % 5 === 0 ? 'moss' : rank % 2 ? 'fern' : 'vine';
    else if (suit === 'swords') species = rank % 3 === 0 ? 'coneflower' : rank % 2 ? 'thistle' : 'reed';
    else if (suit === 'pentacles') species = rank % 4 === 0 ? 'mushroom' : 'tree';
    // each day's colour: it follows the day, so an old plant keeps its own
    const hue = (day * 3 + rank) % 5;
    const leafHue = rank % 3 === 0 ? 1 : rank % 7 === 0 ? 2 : 0;

    // the golden ratio walks consecutive days apart; it is by calendar day, not by
    // position in the list, so an old plant never shuffles when a new one is added
    const u = (day * GOLDEN) % 1;
    const x = u < 0.5 ? 0.02 + u * 0.44 : 0.76 + (u - 0.5) * 0.44;

    const court = rank >= 11 && suit !== 'major';
    const height =
      suit === 'major' ? 0.28 + (Math.min(rank, 21) / 21) * 0.14 : court ? 0.3 + r() * 0.08 : 0.13 + rank * 0.016;

    const age = Math.max(0, today - day);
    if (suit === 'major') {
      // the major arcana are islands: they drift, so where they start doesn't matter much
      const flora: Flora = (['tree', 'arch', 'gate', 'sundial', 'flower'] as const)[rank % 5];
      const high = r() < 0.6;
      return {
        id: `draw-${d.date}`,
        species: 'island',
        x: (day * GOLDEN) % 1,
        y: high ? 0.07 + r() * 0.2 : 0.58 + r() * 0.2,
        flora,
        tint: (day * 5 + rank) % 6,
        dir: 1,
        height: 0.1 + (Math.min(rank, 21) / 21) * 0.26 + r() * 0.05,
        lean: 0,
        phase: r() * Math.PI * 2,
        // islands don't sprout: they arrive, from an edge, a little while after you look up
        delay: age === 0 ? 8 : 10 + r() * 40,
        duration: 1,
        maturity: 1,
      } satisfies Plant;
    }
    return {
      id: `draw-${d.date}`,
      species,
      x,
      hue,
      leafHue,
      // moss only hangs; a toadstool and a stair only stand
      dir: species === 'moss' ? -1 : species === 'mushroom' ? 1 : d.reversed ? -1 : 1,
      height,
      lean: (r() - 0.5) * 0.5,
      phase: r() * Math.PI * 2,
      delay: age === 0 ? 0 : r() * 6,
      duration: age === 0 ? 20 : 8 + r() * 6,
      maturity: 0.35 + 0.65 * smooth(0, 30, age),
    } satisfies Plant;
  });
}

/**
 * Small far-off islets, always drifting somewhere in the sky, so it reads as a garden in the sky even before your own
 * major arcana have arrived. Small, so they cross slowly, like things far away.
 */
export function islets(): Plant[] {
  const r = rng(53);
  const flora: Flora[] = ['flower', 'tree', 'flower', 'tree'];
  return flora.map((f, i) => ({
    id: `islet-${i}`,
    species: 'island' as const,
    x: 0.15 + i * 0.22,
    y: 0.15 + r() * 0.5,
    flora: f,
    tint: Math.floor(r() * 6),
    dir: 1 as const,
    height: 0.045 + r() * 0.035,
    lean: 0,
    phase: r() * Math.PI * 2,
    delay: 2 + i * 14 + r() * 8,
    duration: 1,
    maturity: 1,
  }));
}

/**
 * The whole sky: your plants, with a few of the wild ones left among them while
 * the garden is young. By about nine readings it is entirely yours.
 */
export function gardenFor(draws: Draw[], nowMs: number): Plant[] {
  const all = plantsFromHistory(draws, nowMs);
  // Islands drift across the whole sky, so more than a few turn it into a crowd:
  // the four most recent major arcana float, the rest have set down as memory.
  const islands = all.filter((p) => p.species === 'island').slice(-3);
  const mine = [...all.filter((p) => p.species !== 'island'), ...islands];
  const wild = ambientPlants();
  const keep = Math.max(2, wild.length - mine.length);
  // wild islands only while you have fewer than two of your own
  const wildKept = wild.slice(0, keep).filter((p) => p.species !== 'island' || islands.length < 2);
  // the undergrowth is drawn first, so the bigger plants stand in front of it; the far islets first of all, behind
  return [...islets(), ...undergrowth(), ...wildKept, ...mine];
}

type Pt = [number, number];

/** How far a plant has grown: its sprouting animation times its real-world age. */
export function plantGrowth(p: Plant, grow: number): number {
  return smooth(0, 1, (grow - p.delay) / p.duration) * p.maturity;
}

const ISLAND_TINTS = 6;

/**
 * Where an island is right now, in canvas px, or null while it is out of sight.
 *
 * Islands don't grow. After `delay` seconds each one drifts in from an edge of the
 * sky, crosses it slowly, leaves, rests offscreen a while, then comes back from
 * whichever edge the next cycle picks — so they arrive and depart from every
 * direction over a session. `still` (reduced motion) parks them at home instead.
 */
/**
 * What a plant's or island's height is a fraction of. On a landscape screen it is just the height; on a tall narrow
 * phone the height alone would make islands wider than the screen and stand the toadstools over everything, so it is
 * capped by the width (plants a little more loosely, so the meadow still rises).
 */
const islandUnit = (w: number, h: number) => Math.min(h, w * 1.3);
const plantUnit = (w: number, h: number) => Math.min(h, w * 1.6);

export function islandPose(
  p: Plant,
  w: number,
  h: number,
  t: number,
  still: boolean,
): { cx: number; cy: number; W: number } | null {
  const W = p.height * islandUnit(w, h) * 0.55;
  const bob = still ? 0 : Math.sin(t * 0.4 + p.phase) * h * 0.008;
  if (still) return { cx: p.x * w, cy: (p.y ?? 0.2) * h, W };

  const local = t - p.delay;
  if (local < 0) return null;
  // the nearer (bigger) an island, the quicker it crosses; the far small ones take their time. Each spends a good while
  // out of the picture, so the sky is often empty and an island arriving is an event.
  const crossing = (70 + (0.4 - Math.min(0.4, p.height)) * 360) * (0.85 + (p.phase % 1) * 0.3);
  const rest = 45 + ((p.phase * 3) % 1) * 110;
  const cycle = crossing + rest;
  const k = Math.floor(local / cycle);
  const u = (local - k * cycle) / crossing;
  if (u > 1) return null;

  const r = rng(Math.floor(p.phase * 10000) + k * 7919);
  const pick = r();
  const m = W * 1.5; // far enough off the edge that nothing pops in
  const along = (a: number, b: number) => a + (b - a) * u;
  const y1 = 0.08 + r() * 0.74;
  const y2 = Math.min(0.85, Math.max(0.06, y1 + (r() - 0.5) * 0.4));
  const x1 = 0.08 + r() * 0.84;
  const x2 = Math.min(0.95, Math.max(0.05, x1 + (r() - 0.5) * 0.4));
  let cx: number;
  let cy: number;
  if (pick < 0.35) {
    cx = along(-m, w + m); // in from the left
    cy = along(y1, y2) * h;
  } else if (pick < 0.7) {
    cx = along(w + m, -m); // in from the right
    cy = along(y1, y2) * h;
  } else if (pick < 0.85) {
    cx = along(x1, x2) * w; // sinking in from above
    cy = along(-m, h + m);
  } else {
    cx = along(x1, x2) * w; // rising in from below
    cy = along(h + m, -m);
  }
  return { cx, cy: cy + bob, W };
}

/* ── the wind ──────────────────────────────────────────────────────────────
 *
 * One wind for the whole garden, instead of every plant swaying on its own loop: a steady breeze from the left, a slow
 * swell in it, and gusts that roll across the screen from left to right. A gust reaches the plants on the left first
 * and the right a few seconds later, so the meadow bends in a wave, and it carries a handful of petals with it.
 */

function hash1(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Where each gust's front is now (0..1 across the screen, off the edges between gusts). */
function gustFronts(t: number): { x: number; n: number; k: number; strength: number }[] {
  const out: { x: number; n: number; k: number; strength: number }[] = [];
  for (let k = 0; k < 3; k++) {
    const period = 13 + k * 7;
    const local = t + k * 5.3;
    const n = Math.floor(local / period);
    const u = local / period - n;
    out.push({ x: -0.4 + u * 2, n, k, strength: 0.5 + 0.6 * hash1(n * 3 + k) });
  }
  return out;
}

/** The wind at a point across the screen (0..1) and a time: about 0.3 in the breeze, up past 1 in a gust. */
export function windAt(x: number, t: number): number {
  let gust = 0;
  for (const f of gustFronts(t)) {
    const d = (x - f.x) / 0.2;
    gust += f.strength * Math.exp(-d * d);
  }
  return 0.3 + 0.1 * Math.sin(t * 0.11) + 0.05 * Math.sin(t * 0.37 + 1.3) + gust;
}

/* ── inks ──────────────────────────────────────────────────────────────────
 *
 * The garden is painted as coverage the compositor reads back, a channel per kind of thing:
 *   red   → leaf, stem, trunk: the level is the leaf colour
 *   green → flower: the level is the flower colour
 *   blue  → on a plant (0–90): how much of it is in shade, so a petal behind the head or the far half of a leaf is
 *           darker; on an island (150–255, red and green low): rock or water, lit to dark
 */

const LEAF_LV = [255, 205, 155, 105, 55, 10];
// 0 pink · 1 lilac · 2 butter · 3 coral · 4 red · 5 white · 6 cornflower blue
const BLOOM_LV = [255, 215, 175, 135, 95, 55, 15];
const shadeOf = (s: number) => Math.round(Math.min(1, Math.max(0, s)) * 90);
const leafInk = (hue: number, shade = 0) => `rgb(${LEAF_LV[hue] ?? 255},0,${shadeOf(shade)})`;
const bloomInk = (hue: number, shade = 0) => `rgb(0,${BLOOM_LV[hue] ?? 255},${shadeOf(shade)})`;
/** Rock of an island's own colour (tint 0–5), or 7 for plain cloud: falling water and mist. */
const rockInk = (tint: number, light: number) =>
  `rgb(${tint * 12},0,${Math.round(150 + Math.min(1, Math.max(0, light)) * 105)})`;
const WATER = 7;
/** Pure black: a window onto another hour. The compositor paints the night sky through it by day, and day by night. */
const PORTAL = 'rgb(0,0,0)';
const STONE = 2; // the grey rock tint: arches, gates, sundials

const STIFF: Partial<Record<Species, number>> = {
  tree: 0.25,
  mushroom: 0.08,
  moss: 0.7,
  vine: 0.6,
  fern: 0.8,
  reed: 1.35,
  lavender: 1.05,
  flower: 1,
  cornflower: 1.05,
  coneflower: 0.9,
  bell: 0.85,
  thistle: 0.7,
  shrub: 0.35,
  umbel: 1.15,
  poppy: 1.4,
  aster: 1.1,
  wisteria: 0.5,
  ivy: 0.75,
};

/**
 * One plant, rooted at (bx, by), H tall, in whatever transform the canvas is in (an island draws its flowers with
 * this too). `wx` is where it stands across the screen, 0..1, for the wind.
 */
function drawPlant(
  g: CanvasRenderingContext2D,
  p: Plant,
  bx: number,
  by: number,
  H: number,
  sway: number,
  open: number,
  still: boolean,
  wx: number,
): void {
  const lh = p.leafHue ?? 0;
  const fh = p.hue ?? 0;
  const LEAF = leafInk(lh, 0.25);
  const FLOWER = bloomInk(fh);
  const stiff = STIFF[p.species] ?? 1;
  const wNow = still ? 0 : windAt(wx, sway);
  // The bend at a point s (0 root … 1 tip) up the stem. Higher up answers the wind a little later, so a gust runs up
  // a stem the way it does a real one; on top of that the plant's own small quick sway, livelier in a gust.
  const bend = (s: number) => {
    if (still) return 0;
    const wv = windAt(wx, sway - s * 0.55);
    const own = Math.sin(sway * (1.5 + (p.phase % 1) * 0.9) + p.phase + s * 1.3) * (0.12 + wv * 0.3);
    return (wv * 0.15 + own * 0.05) * stiff;
  };
  const N = 18;
  const pts: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const b = bend(s) * s * s;
    // a bent stem stands a little lower than a straight one
    const rise = H * s * (1 - 0.3 * Math.min(1, b * b * 4));
    pts.push([bx + (p.lean * s * s + b) * H, by - p.dir * rise]);
  }
  const tip = pts[N];
  /** The direction the stem is growing at point i, in radians. */
  const dirAt = (i: number) => {
    const j = Math.min(N, Math.max(1, i));
    return Math.atan2(pts[j][1] - pts[j - 1][1], pts[j][0] - pts[j - 1][0]);
  };
  const nod = still ? 0 : Math.sin(sway * 1.9 + p.phase) * 0.08 * (0.4 + wNow);

  const stroke = (from: Pt, to: Pt, width: number, colour: string) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(from[0], from[1]);
    g.lineTo(to[0], to[1]);
    g.stroke();
  };
  const disc = (cx: number, cy: number, rx: number, ry: number, rot: number, colour: string) => {
    g.fillStyle = colour;
    g.beginPath();
    g.ellipse(cx, cy, Math.max(0.6, rx), Math.max(0.6, ry), rot, 0, Math.PI * 2);
    g.fill();
  };
  /** A stem that thins toward its tip. */
  const stem = (width: number, upto = N, hue = lh, shade = 0.3) => {
    g.strokeStyle = leafInk(hue, shade);
    for (let i = 0; i < upto; i++) {
      g.lineWidth = Math.max(1, width * (1 - 0.5 * (i / upto)));
      g.beginPath();
      g.moveTo(pts[i][0], pts[i][1]);
      g.lineTo(pts[i + 1][0], pts[i + 1][1]);
      g.stroke();
    }
  };
  /**
   * A leaf or petal: pointed at both ends, widest a little below the middle. With `dark`, one half is painted again
   * in shade, so it has a midrib and a far side.
   */
  const blade = (x: number, y: number, ang: number, len: number, wid: number, lit: string, dark?: string) => {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const ex = x + c * len;
    const ey = y + s * len;
    const mx = x + c * len * 0.42;
    const my = y + s * len * 0.42;
    const nx = -s * wid;
    const ny = c * wid;
    g.fillStyle = lit;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(mx + nx, my + ny, ex, ey);
    g.quadraticCurveTo(mx - nx, my - ny, x, y);
    g.fill();
    if (dark) {
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(mx - nx, my - ny, ex, ey);
      g.closePath();
      g.fill();
    }
  };
  /** Leaves off the stem at the given points, alternating sides, smaller toward the top, fluttering in a gust. */
  const leaves = (nodes: number[], len: number, hue = lh, spread = 0.95, narrow = 0.32) => {
    nodes.forEach((i, k) => {
      if (i >= N) return;
      const side = k % 2 ? 1 : -1;
      const flutter = still ? 0 : Math.sin(sway * 2.3 + p.phase + i) * 0.12 * (0.3 + wNow);
      const a = dirAt(i) + side * spread + flutter;
      const L = len * (1 - (i / N) * 0.45);
      blade(pts[i][0], pts[i][1], a, L, L * narrow, leafInk(hue, 0.05), leafInk(hue, 0.7));
    });
  };
  /**
   * A flower head seen a little from the side: petals round a centre, the disc squashed by `tilt` and turned by
   * `roll`. The petals behind are drawn first and in shade, the ones in front over them; `droop` swings the petals
   * down past the centre, like a coneflower's.
   */
  const head = (
    cx: number,
    cy: number,
    o: {
      petals: number;
      len: number;
      wid: number;
      tilt: number;
      roll: number;
      hue: number;
      centre: number;
      centreInk: (shade: number) => string;
      droop?: number;
      ragged?: boolean;
    },
  ) => {
    const cr = Math.cos(o.roll);
    const sr = Math.sin(o.roll);
    const at = (u: number, v: number): Pt => [cx + u * cr - v * sr, cy + u * sr + v * cr];
    const sq = 1 - o.tilt;
    const angles = Array.from({ length: o.petals }, (_, k) => (k / o.petals) * Math.PI * 2 + p.phase).sort(
      (a, b) => Math.sin(a) - Math.sin(b),
    );
    // in a gust the petals stream back a little
    const stream = still ? 0 : wNow * 0.06;
    for (const a of angles) {
      const back = Math.sin(a) < 0;
      const [x0, y0] = at(Math.cos(a) * o.centre * 0.6, Math.sin(a) * o.centre * 0.6 * sq);
      const [x1, y1] = at(Math.cos(a) * o.len + stream * o.len, Math.sin(a) * o.len * sq + (o.droop ?? 0) * o.len);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const len = Math.max(1.5, Math.hypot(x1 - x0, y1 - y0));
      // lit from the upper left, like the clouds
      const shade = back ? 0.7 : 0.05 + 0.3 * Math.max(0, Math.cos(a));
      blade(x0, y0, ang, len, o.wid, bloomInk(o.hue, shade));
      if (o.ragged) {
        // a cornflower's frayed rim: little teeth at the end of each floret
        blade(x1, y1, ang - 0.5, len * 0.28, o.wid * 0.5, bloomInk(o.hue, shade));
        blade(x1, y1, ang + 0.5, len * 0.28, o.wid * 0.5, bloomInk(o.hue, shade));
      }
    }
    const [ccx, ccy] = at(0, 0);
    const squash = Math.max(0.45, sq);
    disc(ccx, ccy, o.centre, o.centre * squash, o.roll, o.centreInk(0.65));
    disc(ccx - o.centre * 0.22, ccy - o.centre * 0.22 * squash, o.centre * 0.62, o.centre * 0.62 * squash, o.roll, o.centreInk(0.05));
  };
  /**
   * A hanging bell: narrow where it hangs, flaring to a scalloped lip, shaded down one side with a dark mouth.
   * `ang` points from where it hangs to its mouth.
   */
  const bellAt = (x: number, y: number, ang: number, L: number, Wd: number, hue: number) => {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const P = (a: number, b: number): Pt => [x + c * a - s * b, y + s * a + c * b];
    const half = (a: number) => Wd * (0.28 + 0.72 * Math.pow(a / L, 1.5));
    g.fillStyle = bloomInk(hue, 0.12);
    g.beginPath();
    for (let j = 0; j <= 8; j++) {
      const q = P((L * j) / 8, -half((L * j) / 8));
      if (j) g.lineTo(q[0], q[1]);
      else g.moveTo(q[0], q[1]);
    }
    for (let j = 0; j <= 6; j++) {
      const q = P(L + (j % 2 ? -L * 0.04 : L * 0.1), -half(L) * 1.2 + ((2.4 * half(L)) * j) / 6);
      g.lineTo(q[0], q[1]);
    }
    for (let j = 8; j >= 0; j--) {
      const q = P((L * j) / 8, half((L * j) / 8));
      g.lineTo(q[0], q[1]);
    }
    g.closePath();
    g.fill();
    g.fillStyle = bloomInk(hue, 0.65);
    g.beginPath();
    g.moveTo(...P(0, 0));
    for (let j = 0; j <= 8; j++) g.lineTo(...P((L * j) / 8, half((L * j) / 8)));
    g.lineTo(...P(L, 0));
    g.closePath();
    g.fill();
    const m = P(L, 0);
    disc(m[0], m[1], half(L) * 0.85, Math.max(0.8, half(L) * 0.3), ang + Math.PI / 2, bloomInk(hue, 1));
  };

  const sw = Math.max(1.5, H * 0.014);
  const faceRoll = dirAt(N) + Math.PI / 2 + nod;

  switch (p.species) {
    case 'fern': {
      // a frond: a curving rachis with leaflets either side, longest a third of the way up and shrinking to the tip
      stem(sw * 0.8);
      for (let i = 2; i < N; i++) {
        const s = i / N;
        const L = H * 0.22 * Math.pow(1 - s, 0.7) * Math.min(1, s * 4);
        const flutter = still ? 0 : Math.sin(sway * 2.1 + p.phase + i * 0.7) * 0.1 * (0.3 + wNow);
        for (const side of [-1, 1]) {
          const a = dirAt(i) + side * (1.15 - s * 0.45) + flutter;
          blade(pts[i][0], pts[i][1], a, L, L * 0.3, leafInk(lh, 0.05), leafInk(lh, 0.6));
        }
      }
      break;
    }
    case 'bell': {
      // bluebells and foxgloves: the stem arches over at the top and the bells hang from it, swinging in the wind
      const top = N - 5;
      stem(sw, top);
      leaves([2, 4], H * 0.2, lh, 0.35, 0.18);
      const a0 = pts[top];
      const side = p.lean >= 0 ? 1 : 1; // arches downwind
      const ctrl: Pt = [tip[0], tip[1]];
      const end: Pt = [tip[0] + side * H * 0.14, tip[1] + p.dir * H * 0.07];
      g.strokeStyle = leafInk(lh, 0.3);
      g.lineWidth = Math.max(1, sw * 0.7);
      g.beginPath();
      g.moveTo(a0[0], a0[1]);
      g.quadraticCurveTo(ctrl[0], ctrl[1], end[0], end[1]);
      g.stroke();
      const bells = 5;
      for (let k = 0; k < bells; k++) {
        const u = 0.25 + (0.75 * k) / (bells - 1);
        const x = (1 - u) * (1 - u) * a0[0] + 2 * (1 - u) * u * ctrl[0] + u * u * end[0];
        const y = (1 - u) * (1 - u) * a0[1] + 2 * (1 - u) * u * ctrl[1] + u * u * end[1];
        const swing = still ? 0 : Math.sin(sway * 1.7 + p.phase + k * 0.9) * 0.18 * (0.3 + wNow) - wNow * 0.3;
        const hang = Math.PI / 2 + swing;
        const ped = H * 0.03;
        const px = x + Math.cos(hang) * ped;
        const py = y + Math.sin(hang) * ped;
        stroke([x, y], [px, py], 1, leafInk(lh, 0.3));
        const size = H * (0.05 + 0.025 * (1 - k / bells)) * (0.6 + 0.4 * open);
        bellAt(px, py, hang, size, size * 0.42, fh);
      }
      break;
    }
    case 'reed': {
      // grasses: a few blades from one root, each bending its own amount, the tallest carrying a nodding seed head
      const blades: [number, number, number][] = [
        [-0.02, 1, 1],
        [0.015, 0.78, 1.3],
        [-0.035, 0.6, 1.6],
        [0.03, 0.68, 0.8],
        [0.0, 0.5, 1.9],
      ];
      blades.forEach(([off, hh, k], b) => {
        const M = 10;
        let prev: Pt | null = null;
        for (let i = 0; i <= M; i++) {
          const s = i / M;
          const bb = bend(s) * k * s * s;
          const q: Pt = [bx + off * H + (p.lean * s * s + bb) * H * hh + (b - 2) * s * H * 0.02, by - p.dir * H * hh * s * (1 - 0.3 * Math.min(1, bb * bb * 4))];
          if (prev) stroke(prev, q, Math.max(1, H * 0.022 * (1 - s * 0.85)), leafInk(lh, b % 2 ? 0.55 : 0.1));
          prev = q;
        }
      });
      // the seed head: spikelets hanging off the top of the main stem, downwind
      for (let i = N - 6; i <= N; i++) {
        const side = i % 2 ? 1 : -1;
        const a = dirAt(i) + side * 0.55 + (still ? 0 : wNow * 0.35);
        blade(pts[i][0], pts[i][1], a, H * 0.045, H * 0.02, bloomInk(2, i % 2 ? 0.55 : 0.1));
      }
      break;
    }
    case 'thistle': {
      stem(sw);
      // spiny leaves: a leaf with little teeth along it
      for (const [i, side] of [[4, -1], [8, 1], [11, -1]] as [number, number][]) {
        const a = dirAt(i) + side * 1.0;
        const L = H * 0.14 * (1 - i / N * 0.4);
        blade(pts[i][0], pts[i][1], a, L, L * 0.34, leafInk(2, 0.05), leafInk(2, 0.6));
        for (let k = 1; k <= 3; k++) {
          const f = k / 4;
          const x = pts[i][0] + Math.cos(a) * L * f;
          const y = pts[i][1] + Math.sin(a) * L * f;
          stroke([x, y], [x + Math.cos(a - side * 1.2) * L * 0.18, y + Math.sin(a - side * 1.2) * L * 0.18], 1, leafInk(2, 0.4));
        }
      }
      // the head: a spiny green bulb with a brush of florets out of the top
      const up = dirAt(N);
      const r = H * 0.045;
      const [cx, cy] = tip;
      for (let k = 0; k < 9; k++) {
        const a = up + Math.PI + (k / 8 - 0.5) * 2.4;
        stroke([cx, cy], [cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 1.5], 1, leafInk(2, 0.45));
      }
      disc(cx, cy, r, r * 0.9, 0, leafInk(2, 0.6));
      disc(cx - r * 0.25, cy - r * 0.25, r * 0.65, r * 0.6, 0, leafInk(2, 0.05));
      const top: Pt = [cx + Math.cos(up) * r * 0.8, cy + Math.sin(up) * r * 0.8];
      const fl = H * 0.065 * (0.5 + 0.5 * open);
      for (let k = 0; k < 15; k++) {
        const a = up + (k / 14 - 0.5) * 1.5 + (still ? 0 : wNow * 0.2);
        const L = fl * (0.7 + 0.3 * hash1(k + p.phase * 10));
        stroke(top, [top[0] + Math.cos(a) * L, top[1] + Math.sin(a) * L], Math.max(1, H * 0.009), bloomInk(fh, k % 3 === 0 ? 0.65 : 0.05));
      }
      break;
    }
    case 'coneflower': {
      // echinacea: petals swept down from a raised brown cone
      stem(sw);
      leaves([4, 8, 11], H * 0.13);
      const L = H * 0.11 * (0.35 + 0.65 * open);
      head(tip[0], tip[1], {
        petals: 12,
        len: L,
        wid: L * 0.32,
        tilt: 0.6,
        roll: faceRoll,
        hue: fh,
        centre: L * 0.34,
        centreInk: (s) => leafInk(4, s),
        droop: 0.85,
      });
      // the cone stands up out of the middle
      const up = dirAt(N);
      disc(tip[0] + Math.cos(up) * L * 0.12, tip[1] + Math.sin(up) * L * 0.12, L * 0.3, L * 0.24, faceRoll, leafInk(4, 0.6));
      disc(tip[0] + Math.cos(up) * L * 0.18 - L * 0.06, tip[1] + Math.sin(up) * L * 0.18 - L * 0.06, L * 0.17, L * 0.13, faceRoll, leafInk(4, 0.05));
      break;
    }
    case 'lavender': {
      stem(sw * 0.8);
      // narrow grey leaves low down
      for (let k = 0; k < 4; k++) {
        const side = k % 2 ? 1 : -1;
        blade(pts[1 + k][0], pts[1 + k][1], dirAt(1 + k) + side * 0.45, H * 0.2, H * 0.03, leafInk(2, 0.05), leafInk(2, 0.6));
      }
      // the spike: whorls of buds, spaced out low on it and crowding together at the top
      const whorls = 9;
      for (let j = 0; j < whorls; j++) {
        const f = j / (whorls - 1);
        const i = Math.min(N, Math.round(N * (0.55 + 0.45 * Math.sqrt(f))));
        const [x, y] = pts[i];
        const along = dirAt(i);
        const r = H * 0.024 * (1 - f * 0.4) * (0.6 + 0.4 * open);
        const across = along + Math.PI / 2;
        // the two behind, then the two in front
        for (const [o, shade] of [[-0.5, 0.75], [0.5, 0.75], [-1, 0.1], [1, 0.25]] as [number, number][]) {
          disc(x + Math.cos(across) * r * o, y + Math.sin(across) * r * o, r * 0.75, r * 1.25, along, bloomInk(fh, shade));
        }
      }
      disc(tip[0], tip[1], H * 0.012, H * 0.022, dirAt(N), bloomInk(fh, 0.2));
      break;
    }
    case 'cornflower': {
      stem(sw * 0.9);
      leaves([3, 6, 9, 12], H * 0.16, 2, 0.5, 0.16);
      const L = H * 0.075 * (0.4 + 0.6 * open) * (p.bloom ?? 1);
      head(tip[0], tip[1], {
        petals: 9,
        len: L,
        wid: L * 0.4,
        tilt: 0.45,
        roll: faceRoll,
        hue: 6,
        centre: L * 0.28,
        centreInk: (s) => bloomInk(6, 0.6 + s * 0.4),
        ragged: true,
      });
      break;
    }
      case 'vine': {
        // a twisted woody vine: two strands wound round each other, brown and mossy, with clumps of moss caught in
        // the twists, small fern leaves off the nodes and thin tendrils curling away. It tapers to the tip, and the
        // wind moves the whole length from its root, so it hangs the way a real one does.
        const down = p.dir === -1 ? 1 : -1;
        const turn = (i: number) => i * 0.62 + p.phase;
        const amp = (s: number) => H * 0.034 * (1 - s * 0.45);
        const strand = (sgn: number, i: number): Pt => [pts[i][0] + Math.sin(turn(i)) * amp(i / N) * sgn, pts[i][1]];
        for (let i = 0; i < N; i++) {
          const f = i / N;
          const wd = Math.max(1.4, H * 0.024 * (1 - f * 0.55));
          const aFront = Math.cos(turn(i)) > 0;
          const seg = (sgn: number, colour: string) => {
            const a1 = strand(sgn, i);
            const a2 = strand(sgn, i + 1);
            g.strokeStyle = colour;
            g.lineWidth = wd;
            g.beginPath();
            g.moveTo(a1[0], a1[1]);
            g.lineTo(a2[0], a2[1]);
            g.stroke();
          };
          // the strand behind first, so each crossing reads as over and under
          if (aFront) {
            seg(-1, LEAFS[1]);
            seg(1, LEAFS[4]);
          } else {
            seg(1, LEAFS[4]);
            seg(-1, LEAFS[1]);
          }
        }
        // moss caught in the twists: little irregular clumps, in three greens
        const mossHues = [LEAFS[1], LEAFS[5], LEAF];
        for (let i = 2; i < N; i += 2) {
          const f = i / N;
          const [x, y] = pts[i];
          const n = 3 + ((i * 7) % 3);
          for (let j = 0; j < n; j++) {
            const ang = (j / n) * Math.PI * 2 + i;
            const r = H * (0.018 + 0.016 * (((i * 13 + j * 5) % 7) / 7)) * (1 - f * 0.45);
            disc(
              x + Math.cos(ang) * amp(f) * 1.2,
              y + Math.sin(ang) * amp(f) * 0.9,
              r * 1.1,
              r * 0.85,
              ang,
              mossHues[(i + j) % 3],
            );
          }
        }
        // small fern leaves: a rachis with leaflets either side
        for (const i of [4, 8, 12, 15]) {
          if (i >= N) continue;
          const side = i % 8 === 4 ? 1 : -1;
          const [x, y] = pts[i];
          const L = H * 0.1 * (1 - (i / N) * 0.4);
          const ex = x + side * L;
          const ey = y + down * -0.2 * L - down * L * 0.3 + L * 0.15 + Math.sin(sway * 0.9 + p.phase + i) * L * 0.08;
          g.strokeStyle = LEAFS[5];
          g.lineWidth = Math.max(1, H * 0.008);
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(ex, ey);
          g.stroke();
          for (let k = 1; k <= 5; k++) {
            const u = k / 6;
            const qx = x + (ex - x) * u;
            const qy = y + (ey - y) * u;
            const ll = L * 0.3 * (1 - u * 0.55);
            stroke([qx, qy], [qx, qy - ll], Math.max(1, H * 0.009), LEAF);
            stroke([qx, qy], [qx, qy + ll], Math.max(1, H * 0.009), LEAF);
          }
        }
        // tendrils: thin brown threads that wander off and curl at the end
        for (const i of [5, 9, 13]) {
          if (i >= N) continue;
          const side = i % 4 === 1 ? 1 : -1;
          const [x, y] = pts[i];
          const sw3 = Math.sin(sway * 0.8 + p.phase + i) * H * 0.012;
          g.strokeStyle = LEAFS[4];
          g.lineWidth = Math.max(1, H * 0.007);
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x + side * H * 0.08 + sw3, y + H * 0.02, x + side * H * 0.06 + sw3, y + H * 0.09);
          g.arc(x + side * H * 0.045 + sw3, y + H * 0.09, H * 0.015, 0, Math.PI * 1.6);
          g.stroke();
        }
        break;
      }
      case 'tree': {
        stem(Math.max(2.4, H * 0.03), N - 3);
        const base = pts[N - 3];
        const lobes: Pt[] = [
          [0, 0],
          [-0.12, 0.05],
          [0.12, 0.05],
          [-0.06, -0.09],
          [0.07, -0.08],
        ];
        for (const [ox, oy] of lobes) {
          disc(
            base[0] + ox * H + Math.sin(sway * 0.6 + p.phase + ox * 9) * H * 0.01,
            base[1] + oy * H * -p.dir,
            H * 0.15,
            H * 0.125,
            0,
            LEAF,
          );
        }
        for (const [ox, oy] of [[-0.1, 0.08], [0.1, 0.06], [0.0, -0.12], [0.14, -0.02]]) {
          disc(base[0] + ox * H, base[1] + oy * H * -p.dir, H * 0.02, H * 0.02, 0, FLOWER);
        }
        break;
      }
      case 'mushroom': {
        // a pair of toadstools: cream stems, red domes, cream spots
        const cap = FLOWERS[4];
        const cream = LEAFS[3];
        const one = (ox: number, hh: number, cr: number, k: number) => {
          const sx = bx + ox * H;
          const topY = by - p.dir * H * hh;
          const lean2 = Math.sin(sway * 0.4 + p.phase + k) * H * 0.012 + p.lean * H * 0.05;
          g.strokeStyle = cream;
          g.lineWidth = Math.max(2, H * 0.07 * cr * 2.6);
          g.beginPath();
          g.moveTo(sx, by);
          g.quadraticCurveTo(sx + lean2, by - p.dir * H * hh * 0.5, sx + lean2 * 1.6, topY);
          g.stroke();
          const cx2 = sx + lean2 * 1.6;
          g.fillStyle = cap;
          g.beginPath();
          g.ellipse(cx2, topY, H * cr, H * cr * 0.62, 0, Math.PI, Math.PI * 2);
          g.fill();
          g.beginPath();
          g.ellipse(cx2, topY, H * cr, H * cr * 0.14, 0, 0, Math.PI * 2);
          g.fill();
          for (const [sx2, sy2, sr] of [[-0.45, -0.28, 0.12], [0.1, -0.4, 0.14], [0.5, -0.2, 0.1], [-0.1, -0.12, 0.08]]) {
            disc(cx2 + sx2 * H * cr, topY + sy2 * H * cr, H * cr * sr, H * cr * sr, 0, cream);
          }
        };
        one(-0.2, 0.55, 0.24, 0);
        one(0.12, 1, 0.3, 1);
        // moss around their feet
        for (let k = 0; k < 6; k++) disc(bx + (k - 2.5) * H * 0.07, by - p.dir * H * 0.03, H * 0.05, H * 0.03, 0, LEAFS[1]);
        break;
      }
      case 'moss': {
        // hanging moss: ragged strands of different lengths and greens that begin above the edge of the screen,
        // thickest at the top and thinning to nothing, each swaying a little differently
        const down = -p.dir;
        const strands = 9;
        const hues = [LEAFS[1], LEAFS[2], LEAFS[5], LEAF];
        const hsh = (k: number) => {
          const v = Math.sin(k * 127.1 + p.phase * 31.7) * 43758.5453;
          return v - Math.floor(v);
        };
        for (let k = 0; k < strands; k++) {
          const x0 = bx + (k / (strands - 1) - 0.5) * H * 0.62 + (hsh(k) - 0.5) * H * 0.08;
          const len = H * (0.25 + 0.75 * hsh(k + 9)) * (1 - Math.abs(k / (strands - 1) - 0.5) * 0.6);
          const hue = hues[k % hues.length];
          g.strokeStyle = hues[(k + 1) % hues.length];
          g.lineWidth = Math.max(1, H * 0.006);
          g.beginPath();
          for (let j = 0; j <= 16; j++) {
            const f = j / 16;
            const x = x0 + Math.sin(sway * 0.7 + p.phase + k * 0.9 + f * 4) * H * 0.035 * f;
            const y = by - down * H * 0.05 + down * len * f;
            if (j === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
          // the fluff of it: small clumps down the strand, fewer and finer toward the tip
          for (let j = 0; j <= 16; j++) {
            const f = j / 16;
            if (hsh(k * 31 + j) < 0.28 + f * 0.3) continue;
            const x = x0 + Math.sin(sway * 0.7 + p.phase + k * 0.9 + f * 4) * H * 0.035 * f + (hsh(k * 7 + j) - 0.5) * H * 0.03;
            const y = by - down * H * 0.05 + down * len * f;
            const r = H * 0.022 * (1.1 - f * 0.8);
            disc(x, y, r * 1.2, r, hsh(j) * 3, hue);
          }
        }
        break;
      }
    case 'shrub': {
      // a bush: woody branches fanning from one root, each ending in a rounded mass of leaves, lit from the upper
      // left and dark underneath, sometimes dotted with small flowers
      const hs = (k: number) => hash1(k * 13.7 + p.phase * 101);
      const B = 5 + Math.floor(hs(1) * 4);
      const masses: [number, number, number][] = [];
      for (let k = 0; k < B; k++) {
        const f = B === 1 ? 0.5 : k / (B - 1);
        const a = -p.dir * Math.PI / 2 + (f - 0.5) * (1.5 + hs(k + 3) * 0.6) + (hs(k + 40) - 0.5) * 0.35;
        const len = H * (0.45 + 0.55 * hs(k + 20)) * (1 - Math.abs(f - 0.5) * 0.5);
        const give = still ? 0 : bend(0.9) * H * (0.4 + hs(k + 7) * 0.5);
        const ex = bx + Math.cos(a) * len + give + p.lean * H * 0.3;
        const ey = by + Math.sin(a) * len;
        g.strokeStyle = leafInk(4, 0.45);
        g.lineWidth = Math.max(1, sw * 0.9);
        g.beginPath();
        g.moveTo(bx, by);
        g.quadraticCurveTo(bx + Math.cos(a) * len * 0.3, ey + (by - ey) * 0.45, ex, ey);
        g.stroke();
        masses.push([ex, ey, H * (0.14 + 0.12 * hs(k + 60))]);
        // a smaller mass partway along some branches
        if (hs(k + 80) > 0.45) masses.push([bx + (ex - bx) * 0.6, by + (ey - by) * 0.6, H * (0.1 + 0.08 * hs(k + 90))]);
      }
      // each mass is a cluster of small leafy clumps, so the bush has a broken, bumpy outline rather than a balloon's;
      // dark undersides first, then the body, then the lit tops, so it still reads as one rounded thing
      const clumps: [number, number, number][] = [];
      masses.forEach(([x, y, r], k) => {
        const n = 6 + Math.floor(hs(k + 500) * 5);
        for (let j = 0; j < n; j++) {
          const a = hs(k * 31 + j + 600) * Math.PI * 2;
          const d = r * 0.62 * Math.sqrt(hs(k * 7 + j + 700));
          clumps.push([x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, r * (0.28 + 0.22 * hs(k * 3 + j + 800))]);
        }
      });
      for (const [x, y, r] of clumps) disc(x + r * 0.2, y + r * 0.28, r, r * 0.85, 0, leafInk(lh, 0.85));
      for (const [x, y, r] of clumps) disc(x, y, r * 0.88, r * 0.76, 0, leafInk(lh, 0.4));
      clumps.forEach(([x, y, r], j) => {
        if (hs(j + 900) > 0.35) disc(x - r * 0.28, y - r * 0.3, r * 0.45, r * 0.36, 0, leafInk(lh, 0.03));
      });
      // leaves sticking out of the edges, fluttering in a gust
      masses.forEach(([x, y, r], k) => {
        for (let j = 0; j < 9; j++) {
          const a = hs(k * 9 + j) * Math.PI * 2;
          const flutter = still ? 0 : Math.sin(sway * 2.2 + p.phase + j + k) * 0.15 * (0.3 + wNow);
          const L = r * (0.25 + 0.2 * hs(k * 13 + j + 50));
          blade(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.58, a + flutter, L, L * 0.38, leafInk(lh, 0.12), leafInk(lh, 0.65));
        }
      });
      if (p.hue !== undefined && hs(99) > 0.25) {
        masses.forEach(([x, y, r], k) => {
          const n = 2 + Math.floor(hs(k + 200) * 4);
          for (let j = 0; j < n; j++) {
            const a = hs(k * 17 + j + 300) * Math.PI * 2;
            const d = r * 0.75 * Math.sqrt(hs(k * 5 + j + 400));
            const fx = x + Math.cos(a) * d;
            const fy = y + Math.sin(a) * d * 0.85;
            const fr = H * 0.028 * (0.5 + 0.5 * open);
            for (let q = 0; q < 5; q++) {
              const pa = (q / 5) * Math.PI * 2 + j;
              disc(fx + Math.cos(pa) * fr * 0.6, fy + Math.sin(pa) * fr * 0.6, fr * 0.55, fr * 0.4, pa, bloomInk(fh, q < 2 ? 0.45 : 0.05));
            }
            disc(fx, fy, fr * 0.28, fr * 0.28, 0, bloomInk(2, 0.4));
          }
        });
      }
      break;
    }
    case 'umbel': {
      // yarrow and queen anne's lace: a tall wiry stem, feathery leaves, and a flat dome of tiny florets on spokes
      stem(sw * 0.75);
      for (const i of [3, 6, 9]) {
        const side = i % 2 ? 1 : -1;
        const a = dirAt(i) + side * 0.7;
        const L = H * 0.12;
        for (let k = 0; k < 5; k++) {
          const u = (k + 1) / 6;
          blade(pts[i][0] + Math.cos(a) * L * u, pts[i][1] + Math.sin(a) * L * u, a + side * 0.9, L * 0.25 * (1 - u * 0.5), L * 0.05, leafInk(lh, 0.1));
          blade(pts[i][0] + Math.cos(a) * L * u, pts[i][1] + Math.sin(a) * L * u, a - side * 0.9, L * 0.25 * (1 - u * 0.5), L * 0.05, leafInk(lh, 0.6));
        }
      }
      const up = dirAt(N);
      const across = up + Math.PI / 2;
      const R = H * 0.1 * (0.4 + 0.6 * open);
      const spokes = 11;
      for (let k = 0; k < spokes; k++) {
        const u = k / (spokes - 1) - 0.5;
        const lift = Math.sqrt(Math.max(0, 1 - 4 * u * u)) * R * 0.55;
        const ex = tip[0] + Math.cos(across) * u * 2 * R + Math.cos(up) * lift;
        const ey = tip[1] + Math.sin(across) * u * 2 * R + Math.sin(up) * lift;
        stroke(tip, [ex, ey], 1, leafInk(lh, 0.4));
        for (let j = 0; j < 4; j++) {
          const a = j * 1.7 + k;
          const fr = R * 0.13;
          disc(ex + Math.cos(a) * fr, ey + Math.sin(a) * fr * 0.6, fr, fr * 0.8, 0, bloomInk(fh, j === 3 ? 0.6 : 0.05 + (u + 0.5) * 0.2));
        }
      }
      break;
    }
    case 'poppy': {
      // a poppy: a thin hairy stem that wanders, a papery cup of four wide petals with a dark heart, and often a
      // nodding bud beside it
      stem(sw * 0.65);
      leaves([2, 4], H * 0.14, lh, 0.5, 0.22);
      if (hash1(p.phase * 7) > 0.35) {
        const i = 9;
        const side = hash1(p.phase * 3) > 0.5 ? 1 : -1;
        const [x, y] = pts[i];
        const e: Pt = [x + side * H * 0.12, y - p.dir * H * 0.2];
        g.strokeStyle = leafInk(lh, 0.3);
        g.lineWidth = Math.max(1, sw * 0.45);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(e[0] + side * H * 0.05, e[1] - p.dir * H * 0.06, e[0] + side * H * 0.03, e[1] + p.dir * H * 0.02);
        g.stroke();
        disc(e[0] + side * H * 0.03, e[1] + p.dir * H * 0.035, H * 0.022, H * 0.032, side * 0.4, leafInk(lh, 0.35));
      }
      const L = H * 0.1 * (0.35 + 0.65 * open) * (p.bloom ?? 1);
      head(tip[0], tip[1], {
        petals: 5,
        len: L,
        wid: L * 0.8,
        tilt: 0.55,
        roll: faceRoll,
        hue: fh,
        centre: L * 0.24,
        centreInk: (s) => leafInk(5, 0.7 + s * 0.3),
      });
      break;
    }
    case 'aster': {
      // a branching wildflower: a main stem that splits into side stalks, each with its own small rayed head, at
      // all different heights
      stem(sw * 0.8);
      leaves([3, 6], H * 0.1, lh, 0.7, 0.2);
      const heads: Pt[] = [tip];
      const nb = 2 + Math.floor(hash1(p.phase * 11) * 4);
      for (let k = 0; k < nb; k++) {
        const i = 6 + Math.floor(hash1(p.phase * 5 + k) * (N - 8));
        const side = k % 2 ? 1 : -1;
        const a = dirAt(i) + side * (0.45 + hash1(k + p.phase) * 0.5);
        const L = H * (0.12 + 0.22 * hash1(k * 3 + p.phase));
        const give = still ? 0 : bend(0.8) * H * 0.3;
        const e: Pt = [pts[i][0] + Math.cos(a) * L + give, pts[i][1] + Math.sin(a) * L];
        g.strokeStyle = leafInk(lh, 0.3);
        g.lineWidth = Math.max(1, sw * 0.5);
        g.beginPath();
        g.moveTo(pts[i][0], pts[i][1]);
        g.quadraticCurveTo(pts[i][0] + Math.cos(a) * L * 0.3, e[1] + (pts[i][1] - e[1]) * 0.2, e[0], e[1]);
        g.stroke();
        heads.push(e);
      }
      heads.forEach((q, k) => {
        const L = H * 0.05 * (0.4 + 0.6 * open) * (k === 0 ? 1.15 : 0.75 + 0.3 * hash1(k + p.phase * 2));
        head(q[0], q[1], {
          petals: 13,
          len: L,
          wid: L * 0.22,
          tilt: 0.3 + 0.3 * hash1(k * 9 + p.phase),
          roll: faceRoll + (k - 1) * 0.3,
          hue: fh,
          centre: L * 0.3,
          centreInk: (s) => bloomInk(2, s * 0.8),
        });
      });
      break;
    }
    case 'wisteria': {
      // wisteria from the top: a woody rope with feathered leaves, and long bunches of bloom hanging straight down
      // from it, heavy enough to swing a little behind the vine
      stem(Math.max(1.5, sw * 1.1), N, 4, 0.4);
      for (const i of [3, 7, 11, 15]) {
        if (i >= N) continue;
        const side = i % 8 === 3 ? 1 : -1;
        const a = dirAt(i) + side * 1.1;
        const L = H * 0.12;
        stroke(pts[i], [pts[i][0] + Math.cos(a) * L, pts[i][1] + Math.sin(a) * L], 1, leafInk(lh, 0.3));
        for (let k = 1; k <= 4; k++) {
          const u = k / 5;
          const x = pts[i][0] + Math.cos(a) * L * u;
          const y = pts[i][1] + Math.sin(a) * L * u;
          blade(x, y, a + 0.9, L * 0.22, L * 0.08, leafInk(lh, 0.05));
          blade(x, y, a - 0.9, L * 0.22, L * 0.08, leafInk(lh, 0.55));
        }
      }
      const racemes = [2, 5, 8, 10, 13, 16, N];
      racemes.forEach((i, k) => {
        if (i > N) return;
        const [x0, y0] = pts[i];
        const len = H * (0.18 + 0.2 * hash1(k * 7 + p.phase)) * (0.4 + 0.6 * open);
        const swing = still ? 0 : (windAt(wx, sway - 0.4) * 0.25 + Math.sin(sway * 1.3 + p.phase + k) * 0.06) * len;
        const M = 9;
        for (let j = 0; j <= M; j++) {
          const f = j / M;
          const x = x0 + swing * f * f;
          const y = y0 + len * f;
          const r = len * 0.11 * (1 - f * 0.65);
          disc(x + r * 0.35, y, r, r * 0.8, 0, bloomInk(fh, 0.65));
          disc(x - r * 0.3, y - r * 0.1, r * 0.8, r * 0.7, 0, bloomInk(fh, j % 2 ? 0.25 : 0.05));
        }
      });
      break;
    }
    case 'ivy': {
      // trailing ivy: a thin stem hanging and wandering, with pointed three-lobed leaves of every size along it
      stem(Math.max(1, sw * 0.5));
      for (let i = 1; i <= N; i++) {
        const k = hash1(i * 3.1 + p.phase * 13);
        if (k < 0.25) continue;
        const side = i % 2 ? 1 : -1;
        const flutter = still ? 0 : Math.sin(sway * 2.4 + p.phase + i) * 0.18 * (0.3 + wNow);
        const a = dirAt(i) + side * 1.2 + flutter;
        const L = H * (0.04 + 0.07 * k) * (1 - (i / N) * 0.3);
        const hue = hash1(i + p.phase) > 0.8 ? 3 : lh;
        const [x, y] = pts[i];
        const ex = x + Math.cos(a) * L * 0.25;
        const ey = y + Math.sin(a) * L * 0.25;
        stroke([x, y], [ex, ey], 1, leafInk(lh, 0.4));
        blade(ex, ey, a + 0.75, L * 0.6, L * 0.3, leafInk(hue, 0.3), leafInk(hue, 0.75));
        blade(ex, ey, a - 0.75, L * 0.6, L * 0.3, leafInk(hue, 0.3), leafInk(hue, 0.75));
        blade(ex, ey, a, L, L * 0.42, leafInk(hue, 0.05), leafInk(hue, 0.6));
      }
      break;
    }
    case 'flower':
    default: {
      // a meadow flower: white daisies with butter centres, orange cosmos, pink and lilac ones; a bud on a side stalk
      stem(sw);
      leaves([4, 7, 10], H * 0.13);
      if (H > 24) {
        const i = 11;
        const side = Math.sin(p.phase * 7) > 0 ? 1 : -1;
        const [x, y] = pts[i];
        const e: Pt = [x + side * H * 0.08, y - p.dir * H * 0.12];
        stroke([x, y], e, Math.max(1, sw * 0.6), leafInk(lh, 0.3));
        blade(e[0], e[1], -p.dir * Math.PI / 2 + side * 0.25, H * 0.045, H * 0.03, bloomInk(fh, 0.4), leafInk(lh, 0.5));
      }
      const daisy = fh === 5;
      const L = H * (daisy ? 0.12 : 0.11) * (0.35 + 0.65 * open) * (p.bloom ?? 1);
      head(tip[0], tip[1], {
        petals: daisy ? 14 : 8,
        len: L,
        wid: L * (daisy ? 0.3 : 0.44),
        tilt: 0.38,
        roll: faceRoll,
        hue: fh,
        centre: L * (daisy ? 0.3 : 0.24),
        // butter centres, except on a butter flower, which gets a brown one
        centreInk: (s) => (fh === 2 ? leafInk(4, s) : bloomInk(2, s * 0.8)),
      });
      break;
    }
  }
}

/**
 * A floating island, after the reference: an upturned crag of earthy rock, faceted and stepped with ledges, a lush
 * green top with grass and ivy spilling over the rim, roots trailing behind it as it drifts, sometimes a thread of
 * water falling off the edge into mist, and something growing or standing on its back. It leans a little into the
 * way it is travelling and rocks gently as it bobs.
 */
function drawIsland(
  g: CanvasRenderingContext2D,
  p: Plant,
  w: number,
  h: number,
  t: number,
  open: number,
  still: boolean,
): void {
  const pose = islandPose(p, w, h, t, still);
  if (!pose) return;
  const { cx, cy, W } = pose;
  // fully off screen: nothing to paint (the water can fall a long way, so allow for it below)
  if (cx < -W * 2 || cx > w + W * 2 || cy < -W * 4 || cy > h + W * 2) return;
  const next = still ? pose : islandPose(p, w, h, t + 0.5, false) ?? pose;
  const vx = (next.cx - cx) / 0.5;
  const tilt = still ? 0 : Math.max(-0.07, Math.min(0.07, (vx / Math.max(20, W)) * 0.6)) + Math.sin(t * 0.33 + p.phase) * 0.02;
  const tint = (p.tint ?? 0) % ISLAND_TINTS;
  const seed = Math.floor(p.phase * 1000);
  const hs = (k: number) => hash1(seed + k * 17.3);
  const wx = Math.min(1, Math.max(0, cx / w));
  const wNow = still ? 0 : windAt(wx, t);
  // roots and ivy trail behind the drift and stream downwind
  const trail = still ? 0 : wNow * 0.22 - Math.max(-0.5, Math.min(0.5, (vx / Math.max(20, W)) * 4));

  g.save();
  g.translate(cx, cy);
  g.rotate(tilt);

  // ── the rock: flat on top, jagged underneath, deepest a little off centre, with a few hanging spurs
  const M = 26;
  const keel = (hs(1) - 0.5) * 0.5;
  const under: Pt[] = [];
  for (let i = 0; i <= M; i++) {
    const u = -1 + (2 * i) / M;
    const off = Math.abs(u - keel * (1 - Math.abs(u)));
    let d = W * 1.05 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, off), 1.5)), 0.85);
    d *= 0.82 + 0.32 * hs(i + 3);
    if (i % 5 === 2) d *= 1.2;
    under.push([u * W, Math.max(W * 0.05, d)]);
  }
  const body = () => {
    g.beginPath();
    g.moveTo(-W, 0);
    for (const q of under) g.lineTo(q[0], q[1]);
    g.lineTo(W, 0);
    g.closePath();
  };
  const grad = g.createLinearGradient(0, 0, 0, W * 1.2);
  grad.addColorStop(0, rockInk(tint, 0.95));
  grad.addColorStop(1, rockInk(tint, 0.05));
  g.fillStyle = grad;
  body();
  g.fill();
  g.save();
  body();
  g.clip();
  // big faces, lit on the left and in shadow on the right, each its own shade
  const faces = 7;
  for (let j = 0; j < faces; j++) {
    const xa = -W + (j * 2 * W) / faces;
    const xb = xa + (2 * W) / faces;
    const light = 0.9 - (j / (faces - 1)) * 0.75 + (hs(j + 60) - 0.5) * 0.25;
    const lean = (hs(j + 70) - 0.5) * W * 0.2;
    g.fillStyle = rockInk(tint, light);
    g.beginPath();
    g.moveTo(xa, 0);
    g.lineTo(xb, 0);
    g.lineTo(xb * 0.4 + keel * W + lean, W * 1.3);
    g.lineTo(xa * 0.4 + keel * W + lean, W * 1.3);
    g.closePath();
    g.fill();
  }
  // ledges: a dark line under a lit lip, wandering across the face
  for (let k = 1; k <= 3; k++) {
    const y0 = W * (0.14 + 0.22 * k);
    g.lineWidth = Math.max(1, W * 0.03);
    g.strokeStyle = rockInk(tint, 0.0);
    g.beginPath();
    for (let x = -W; x <= W; x += W / 8) {
      const y = y0 + Math.sin(x / W * 5 + k * 2 + seed) * W * 0.04;
      if (x === -W) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.lineWidth = 1;
    g.strokeStyle = rockInk(tint, 1);
    g.beginPath();
    for (let x = -W; x <= W; x += W / 8) {
      const y = y0 - W * 0.03 + Math.sin(x / W * 5 + k * 2 + seed) * W * 0.04;
      if (x === -W) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // a few cracks
  g.strokeStyle = rockInk(tint, 0.05);
  g.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const x0 = (hs(k + 80) - 0.5) * W * 1.4;
    g.beginPath();
    g.moveTo(x0, W * 0.08);
    g.lineTo(x0 + (hs(k + 81) - 0.5) * W * 0.2, W * (0.35 + hs(k + 82) * 0.4));
    g.stroke();
  }
  // the earth under the turf
  g.fillStyle = leafInk(4, 0.55);
  g.beginPath();
  g.moveTo(-W, 0);
  for (let x = -W; x <= W; x += W / 10) g.lineTo(x, W * (0.05 + 0.03 * hs(x * 3 + 90)));
  g.lineTo(W, 0);
  g.closePath();
  g.fill();
  g.restore();

  // loose stones drifting under it, each on its own slow bob
  for (let k = 0; k < 3; k++) {
    const bobY = still ? 0 : Math.sin(t * 0.5 + p.phase * 2 + k * 2.1) * W * 0.04;
    const sx = (hs(k + 30) - 0.5) * W * 2.6;
    const sy = W * (0.9 + hs(k + 31) * 0.6) + bobY;
    const r = W * (0.06 + 0.06 * hs(k + 32));
    g.fillStyle = rockInk(tint, 0.6);
    g.beginPath();
    g.moveTo(sx - r, sy);
    g.lineTo(sx + r, sy);
    g.lineTo(sx + r * 0.2, sy + r * 1.8);
    g.closePath();
    g.fill();
    g.fillStyle = leafInk(0, 0.1);
    g.beginPath();
    g.ellipse(sx, sy, r * 1.05, r * 0.3, 0, Math.PI, Math.PI * 2);
    g.fill();
  }

  // roots, thin and brown, trailing
  for (let i = 4; i <= M - 4; i += 3) {
    const [rx, ry] = under[i];
    const len = W * (0.25 + 0.45 * hs(i + 40));
    let prev: Pt = [rx, ry - W * 0.04];
    for (let j = 1; j <= 8; j++) {
      const f = j / 8;
      const q: Pt = [
        rx + trail * len * f * f + (still ? 0 : Math.sin(t * 1.2 + i + f * 3) * len * 0.05 * f),
        ry + len * f,
      ];
      g.strokeStyle = leafInk(4, 0.6);
      g.lineWidth = Math.max(1, W * 0.02 * (1 - f * 0.7));
      g.beginPath();
      g.moveTo(prev[0], prev[1]);
      g.lineTo(q[0], q[1]);
      g.stroke();
      prev = q;
    }
  }

  // ── the turf: a lush green cap, a darker band under it, grass along its top
  g.fillStyle = leafInk(5, 0.35);
  g.beginPath();
  g.moveTo(-W * 1.04, W * 0.02);
  for (let x = -W * 1.04; x <= W * 1.04; x += W / 12) g.lineTo(x, W * (0.04 + 0.04 * hs(x * 7 + 120)));
  g.lineTo(W * 1.04, -W * 0.02);
  g.closePath();
  g.fill();
  g.fillStyle = leafInk(0, 0.05);
  g.beginPath();
  g.moveTo(-W * 1.04, W * 0.01);
  for (let x = -W * 1.04; x <= W * 1.04; x += W / 14) g.lineTo(x, -W * (0.03 + 0.03 * hs(x * 5 + 130)));
  g.lineTo(W * 1.04, W * 0.01);
  g.closePath();
  g.fill();
  const tufts = Math.max(10, Math.round(W * 0.9));
  for (let k = 0; k <= tufts; k++) {
    const x = -W + (2 * W * k) / tufts;
    const L = W * (0.035 + 0.05 * hs(k + 140));
    const a = -Math.PI / 2 + (still ? 0 : wNow * 0.35 + Math.sin(t * 2 + k) * 0.08) + (hs(k + 141) - 0.5) * 0.5;
    g.strokeStyle = leafInk(k % 3 ? 0 : 5, k % 2 ? 0.05 : 0.45);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, -W * 0.02);
    g.lineTo(x + Math.cos(a) * L, -W * 0.02 + Math.sin(a) * L);
    g.stroke();
  }
  // ivy and grass spilling over the rim, longest at the ends
  const strands = 9;
  for (let k = 0; k < strands; k++) {
    const u = -0.95 + (1.9 * k) / (strands - 1) + (hs(k + 150) - 0.5) * 0.1;
    const x0 = u * W;
    const y0 = W * 0.02;
    const len = W * (0.12 + 0.35 * hs(k + 151) * (0.4 + Math.abs(u)));
    let prev: Pt = [x0, y0];
    for (let j = 1; j <= 7; j++) {
      const f = j / 7;
      const q: Pt = [x0 + trail * len * 0.6 * f * f + (still ? 0 : Math.sin(t * 1.4 + k + f * 2) * len * 0.06 * f), y0 + len * f];
      g.strokeStyle = leafInk(k % 2 ? 5 : 1, 0.3);
      g.lineWidth = Math.max(1, W * 0.012);
      g.beginPath();
      g.moveTo(prev[0], prev[1]);
      g.lineTo(q[0], q[1]);
      g.stroke();
      if (j % 2 === 0) {
        g.fillStyle = leafInk(k % 2 ? 0 : 5, j % 4 ? 0.1 : 0.55);
        g.beginPath();
        g.ellipse(q[0] + (j % 4 ? 1 : -1) * W * 0.02, q[1], Math.max(0.8, W * 0.025), Math.max(0.8, W * 0.016), 0.5, 0, Math.PI * 2);
        g.fill();
      }
      prev = q;
    }
  }

  // ── what lives on its back
  const baseY = -W * 0.03;
  const mini = (x: number, species: Species, S: number, hue: number, k: number) =>
    drawPlant(
      g,
      { id: '', species, x: wx, dir: 1, height: 0, lean: (hs(k + 200) - 0.5) * 0.4, phase: p.phase + k, delay: 0, duration: 1, maturity: 1, hue, leafHue: hs(k + 210) > 0.5 ? 0 : 5 },
      x,
      baseY,
      S,
      t,
      open,
      still,
      wx,
    );
  /** A tree: a tapered trunk with two limbs and a canopy of clumps, dark underneath and lit on top. */
  const tree = (x: number, y: number, S: number, leafHue: number) => {
    const sway2 = still ? 0 : (wNow * 0.05 + Math.sin(t * 1.1 + p.phase + x) * 0.015) * S;
    const trunkTop: Pt = [x + sway2 * 0.3, y - S * 0.55];
    for (let j = 0; j < 6; j++) {
      const f0 = j / 6;
      const f1 = (j + 1) / 6;
      g.strokeStyle = leafInk(4, 0.45);
      g.lineWidth = Math.max(1.2, S * (0.075 - 0.04 * f0));
      g.beginPath();
      g.moveTo(x + (trunkTop[0] - x) * f0 * f0, y + (trunkTop[1] - y) * f0);
      g.lineTo(x + (trunkTop[0] - x) * f1 * f1, y + (trunkTop[1] - y) * f1);
      g.stroke();
    }
    g.lineWidth = Math.max(1, S * 0.03);
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + sway2 * 0.15, y - S * 0.32);
      g.quadraticCurveTo(x + side * S * 0.1, y - S * 0.45, x + side * S * 0.2 + sway2 * 0.5, y - S * 0.6);
      g.stroke();
    }
    const clumps: [number, number, number][] = [
      [0, -0.74, 0.3],
      [-0.24, -0.62, 0.23],
      [0.26, -0.64, 0.24],
      [-0.1, -0.92, 0.2],
      [0.15, -0.9, 0.2],
      [0.36, -0.5, 0.15],
      [-0.34, -0.48, 0.16],
      [0.02, -0.54, 0.2],
    ];
    for (const [ox, oy, r] of clumps) {
      g.fillStyle = leafInk(leafHue, 0.8);
      g.beginPath();
      g.ellipse(x + ox * S + sway2 * -oy, y + oy * S + r * S * 0.12, r * S, r * S * 0.85, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (const [ox, oy, r] of clumps) {
      g.fillStyle = leafInk(leafHue, 0.05);
      g.beginPath();
      g.ellipse(x + ox * S + sway2 * -oy - r * S * 0.15, y + oy * S - r * S * 0.18, r * S * 0.7, r * S * 0.55, 0, 0, Math.PI * 2);
      g.fill();
    }
  };
  const bush = (x: number, S: number, hue: number) => {
    for (const [ox, oy, r, s] of [[-0.3, -0.3, 0.4, 0.75], [0.3, -0.32, 0.42, 0.8], [0, -0.55, 0.45, 0.7], [-0.15, -0.6, 0.3, 0.05], [0.2, -0.5, 0.3, 0.1]] as [number, number, number, number][]) {
      g.fillStyle = leafInk(hue, s);
      g.beginPath();
      g.ellipse(x + ox * S, baseY + oy * S, r * S, r * S * 0.8, 0, 0, Math.PI * 2);
      g.fill();
    }
  };
  /** Stone, laid in blocks: a lit face, a shaded bevel and the joints between. */
  const masonry = (path: () => void, thick: number, joints: Pt[][]) => {
    g.lineCap = 'butt';
    g.strokeStyle = rockInk(STONE, 0.25);
    g.lineWidth = thick;
    path();
    g.stroke();
    g.save();
    g.translate(-thick * 0.12, -thick * 0.12);
    g.strokeStyle = rockInk(STONE, 0.95);
    g.lineWidth = thick * 0.62;
    path();
    g.stroke();
    g.restore();
    g.strokeStyle = rockInk(STONE, 0.05);
    g.lineWidth = 1;
    for (const [a, b] of joints) {
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
    g.lineCap = 'round';
  };
  /** Moss along a curve and ivy hanging from it. */
  const mossOn = (pts2: Pt[]) => {
    pts2.forEach(([x, y], k) => {
      g.fillStyle = leafInk(k % 2 ? 0 : 5, k % 3 ? 0.1 : 0.5);
      g.beginPath();
      g.ellipse(x, y, Math.max(1, W * 0.05), Math.max(1, W * 0.03), 0, 0, Math.PI * 2);
      g.fill();
      if (k % 2 === 0) {
        const len = W * (0.1 + 0.15 * hs(k + 300));
        g.strokeStyle = leafInk(5, 0.3);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + trail * len * 0.5, y + len);
        g.stroke();
      }
    });
  };

  let waterFrom: number | null = hs(90) > 0.55 ? W * (0.35 + 0.4 * hs(91)) * (hs(92) > 0.5 ? 1 : -1) : null;
  switch (p.flora) {
    case 'arch': {
      // a ruined arch of stone blocks, grown over, with trees either side and water falling past it
      const R = W * 0.3;
      const ph = W * 0.75;
      const thick = W * 0.15;
      const path = () => {
        g.beginPath();
        g.moveTo(-R, baseY);
        g.lineTo(-R, baseY - ph);
        g.arc(0, baseY - ph, R, Math.PI, 0);
        g.lineTo(R, baseY);
      };
      // through the arch, another hour
      g.fillStyle = PORTAL;
      g.beginPath();
      g.moveTo(-R + thick * 0.3, baseY);
      g.lineTo(-R + thick * 0.3, baseY - ph);
      g.arc(0, baseY - ph, R - thick * 0.3, Math.PI, 0);
      g.lineTo(R - thick * 0.3, baseY);
      g.closePath();
      g.fill();
      const joints: Pt[][] = [];
      for (let y = baseY - W * 0.13; y > baseY - ph; y -= W * 0.13) {
        joints.push([[-R - thick / 2, y], [-R + thick / 2, y]], [[R - thick / 2, y], [R + thick / 2, y]]);
      }
      for (let a = Math.PI + 0.35; a < Math.PI * 2; a += 0.38) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        joints.push([[c * (R - thick / 2), baseY - ph + s * (R - thick / 2)], [c * (R + thick / 2), baseY - ph + s * (R + thick / 2)]]);
      }
      masonry(path, thick, joints);
      const crown: Pt[] = [];
      for (let a = Math.PI * 1.15; a <= Math.PI * 1.85; a += 0.12) crown.push([Math.cos(a) * (R + thick * 0.4), baseY - ph + Math.sin(a) * (R + thick * 0.4)]);
      mossOn(crown);
      tree(-W * 0.68, baseY, W * 0.5, 0);
      tree(W * 0.7, baseY, W * 0.4, 5);
      bush(-W * 0.25, W * 0.16, 1);
      mini(W * 0.15, 'flower', W * 0.2, 5, 1);
      mini(W * 0.45, 'flower', W * 0.16, 3, 2);
      waterFrom = W * 0.05;
      break;
    }
    case 'gate': {
      // a round moon gate of stone with a bush grown up one side
      const R = W * 0.32;
      const thick = W * 0.11;
      const c0 = baseY - R * 1.02;
      const path = () => {
        g.beginPath();
        g.arc(0, c0, R, 0, Math.PI * 2);
      };
      // through the gate, another hour
      g.fillStyle = PORTAL;
      g.beginPath();
      g.arc(0, c0, R - thick * 0.3, 0, Math.PI * 2);
      g.fill();
      const joints: Pt[][] = [];
      for (let a = 0; a < Math.PI * 2; a += 0.42) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        joints.push([[c * (R - thick / 2), c0 + s * (R - thick / 2)], [c * (R + thick / 2), c0 + s * (R + thick / 2)]]);
      }
      masonry(path, thick, joints);
      const crown: Pt[] = [];
      for (let a = Math.PI * 1.2; a <= Math.PI * 1.6; a += 0.12) crown.push([Math.cos(a) * (R + thick * 0.4), c0 + Math.sin(a) * (R + thick * 0.4)]);
      mossOn(crown);
      bush(-W * 0.55, W * 0.22, 0);
      tree(W * 0.62, baseY, W * 0.42, 1);
      mini(-W * 0.2, 'lavender', W * 0.2, 1, 3);
      mini(W * 0.2, 'flower', W * 0.16, 5, 4);
      break;
    }
    case 'sundial': {
      // a pedestal with its dial, in a ring of flowers
      g.fillStyle = rockInk(STONE, 0.7);
      g.beginPath();
      g.moveTo(-W * 0.07, baseY);
      g.lineTo(-W * 0.05, baseY - W * 0.32);
      g.lineTo(W * 0.05, baseY - W * 0.32);
      g.lineTo(W * 0.07, baseY);
      g.closePath();
      g.fill();
      g.fillStyle = rockInk(STONE, 0.95);
      g.beginPath();
      g.ellipse(0, baseY - W * 0.33, W * 0.2, W * 0.05, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = rockInk(STONE, 0.1);
      g.beginPath();
      g.moveTo(-W * 0.02, baseY - W * 0.34);
      g.lineTo(W * 0.1, baseY - W * 0.34);
      g.lineTo(-W * 0.02, baseY - W * 0.46);
      g.closePath();
      g.fill();
      for (let k = 0; k < 6; k++) {
        const species: Species = (['flower', 'cornflower', 'flower', 'lavender', 'flower', 'coneflower'] as const)[k];
        mini((-0.8 + k * 0.32) * W, species, W * (0.16 + 0.08 * hs(k + 400)), [5, 6, 3, 1, 0, 3][k], k + 10);
      }
      bush(W * 0.75, W * 0.18, 5);
      break;
    }
    case 'flower': {
      // a little meadow
      bush(-W * 0.78, W * 0.2, 5);
      bush(W * 0.8, W * 0.16, 0);
      for (let k = 0; k < 9; k++) {
        const species: Species = (['flower', 'flower', 'cornflower', 'coneflower', 'flower', 'lavender', 'flower', 'bell', 'reed'] as const)[k];
        mini((-0.7 + k * 0.17) * W, species, W * (0.18 + 0.14 * hs(k + 500)), [5, 3, 6, 0, 5, 1, 3, 6, 2][k], k + 20);
      }
      break;
    }
    case 'tree':
    default: {
      // a big tree, with a smaller one, bushes and flowers at its feet
      tree(-W * 0.1, baseY, W * 0.85, hs(600) > 0.5 ? 0 : 5);
      tree(W * 0.6, baseY, W * 0.45, 1);
      bush(-W * 0.7, W * 0.2, 5);
      mini(W * 0.25, 'flower', W * 0.16, 5, 30);
      mini(-W * 0.45, 'flower', W * 0.14, 3, 31);
      mini(W * 0.85, 'cornflower', W * 0.14, 6, 32);
    }
  }

  // ── water off the rim: a few threads falling and fraying into mist
  if (waterFrom !== null) {
    // on some islands the water falls up, off the rim and into the clouds
    const up = p.flora !== 'arch' && hs(95) > 0.5 ? -1 : 1;
    const fallH = W * (1.4 + hs(93)) * up;
    const lean = still ? 0 : wNow * W * 0.12;
    for (let k = 0; k < 3; k++) {
      let prev: Pt = [waterFrom + (k - 1) * W * 0.03, baseY];
      for (let j = 1; j <= 10; j++) {
        const f = j / 10;
        const q: Pt = [waterFrom + (k - 1) * W * 0.03 * (1 + f * 2) + lean * f * f, baseY + fallH * f];
        g.globalAlpha = Math.max(0.15, 1 - f * 0.9);
        g.strokeStyle = rockInk(WATER, k === 1 ? 1 : 0.4);
        g.lineWidth = Math.max(1.2, W * 0.035 * (1 - f * 0.4));
        g.beginPath();
        g.moveTo(prev[0], prev[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
        prev = q;
      }
    }
    // spray: bright flecks running down it
    g.globalAlpha = 1;
    for (let k = 0; k < 10; k++) {
      const f = ((((still ? 0 : t) * 0.55 + k / 10 + p.phase) % 1) + 1) % 1;
      // rising water starts from the rim too: the flecks run the same way the water goes
      g.fillStyle = rockInk(WATER, 1);
      g.beginPath();
      g.ellipse(waterFrom + (hs(k + 100) - 0.5) * W * 0.1 * (1 + f * 2) + lean * f * f, baseY + f * fallH, Math.max(0.8, W * 0.012), Math.max(1.2, W * 0.03), 0, 0, Math.PI * 2);
      g.fill();
    }
    // and the mist it ends in
    for (let k = 0; k < 7; k++) {
      g.globalAlpha = 0.35 + 0.25 * hs(k + 110);
      g.fillStyle = rockInk(WATER, 1);
      g.beginPath();
      g.ellipse(waterFrom + lean + (hs(k + 111) - 0.5) * W * 0.5, baseY + fallH + (hs(k + 112) - 0.5) * W * 0.2, W * (0.08 + 0.08 * hs(k + 113)), W * (0.05 + 0.04 * hs(k + 114)), 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  g.restore();
}

/**
 * Drifts of tiny blossoms in the meadow, between the stems: dabs of colour that read as a mass of flowers rather
 * than single ones, like flowers in a painting seen from a distance. They shiver as a gust goes over.
 */
function drawDrifts(g: CanvasRenderingContext2D, w: number, h: number, t: number, open: number, still: boolean, presence = 1): void {
  const r = rng(91);
  const drifts = 16;
  for (let d = 0; d < drifts; d++) {
    const x0 = (d + 0.2 + r() * 0.6) / drifts;
    const hue = [5, 3, 0, 5, 6, 1, 3, 5, 2, 0, 5, 3, 6, 5, 0, 1][d];
    const width = (0.05 + r() * 0.06) * w;
    const lift = (0.05 + r() * 0.08) * h;
    const dots = 70;
    const wv = still ? 0 : windAt(x0, t);
    for (let k = 0; k < dots; k++) {
      const u = r();
      const v = r();
      // while the meadow is still coming up, only some of each drift is there; the rest fills in as it grows
      if (k >= dots * presence) {
        // use up the same draws a painted dot would (size, colour, shade), so the dots that are showing keep their places
        r();
        r();
        r();
        continue;
      }
      const x = x0 * w + (u - 0.5) * width + (still ? 0 : Math.sin(t * 2.4 + k) * wv * 1.2);
      const y = h + 2 - v * v * lift - 2;
      const s = (1.2 + r() * 1.8) * (0.6 + 0.4 * open);
      g.fillStyle = bloomInk(r() < 0.82 ? hue : 5, r() < 0.3 ? 0.6 : 0.05);
      g.beginPath();
      g.ellipse(x, y, s, s * 0.8, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/**
 * Petals blown along by each gust: they ride its front across the screen, rising as they go, tumbling, and smeared
 * along the way they travel, like petals caught in a long exposure.
 */
function drawBlownPetals(g: CanvasRenderingContext2D, w: number, h: number, t: number, presence = 1): void {
  for (const f of gustFronts(t)) {
    if (f.x < -0.2 || f.x > 1.2) continue;
    // no petals to blow until there are flowers to blow them off
    const count = Math.round((6 + f.strength * 6) * presence);
    for (let j = 0; j < count; j++) {
      const r1 = hash1(f.n * 31 + f.k * 7 + j);
      const r2 = hash1(f.n * 13 + j * 5 + f.k + 0.5);
      const r3 = hash1(f.n * 7 + j * 11 + f.k * 3);
      const x = (f.x + (r1 - 0.5) * 0.25) * w;
      const y = h * (0.5 + r2 * 0.48) - (f.x + 0.4) * h * 0.14 * (0.4 + r1) + Math.sin(t * 2.6 + j) * 5;
      const hue = [5, 0, 6, 3, 5, 1, 0, 6][j % 8];
      const spin = t * (2 + r3 * 3) + j;
      const rx = 2.4 + r3 * 1.6;
      const ry = Math.max(0.5, 1.3 * Math.abs(Math.cos(spin)));
      // the smear behind it, fading
      for (let s = 3; s >= 1; s--) {
        g.globalAlpha = 0.18 * (4 - s);
        g.fillStyle = bloomInk(hue, 0.2);
        g.beginPath();
        g.ellipse(x - s * rx * 1.6, y + s * 0.6, rx * 1.4, ry * 0.8, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = bloomInk(hue, 0.05);
      g.beginPath();
      g.ellipse(x, y, rx, ry, spin * 0.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

/**
 * Paint every plant. `grow` is seconds since the sky mounted (drives the
 * sprouting); `sway` is the wind clock, kept separate so reduced-motion can
 * freeze the wind without stunting the plants; `open` is 0..1, how far the
 * flowers have opened (the real sun, decided by the caller).
 */
export function drawGarden(
  g: CanvasRenderingContext2D,
  plants: Plant[],
  w: number,
  h: number,
  grow: number,
  sway: number,
  open: number,
  still = false,
): void {
  g.clearRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // the drifts and the blown petals come from the meadow, so they wait for it: the drifts fill in as it sprouts, the
  // petals start once it has flowered
  const meadow = still ? 1 : smooth(2, 9, grow);
  const blown = smooth(9, 15, grow);
  drawDrifts(g, w, h, sway, open, still, meadow);
  for (const p of plants) {
    if (p.species === 'island') {
      drawIsland(g, p, w, h, still ? 0 : sway, open, still);
      continue;
    }
    const growth = plantGrowth(p, grow);
    if (growth <= 0.01) continue;
    const H = p.height * plantUnit(w, h) * growth;
    drawPlant(g, p, p.x * w, p.dir === 1 ? h + 2 : -2, H, sway, open, still, p.x);
  }
  if (!still && blown > 0) drawBlownPetals(g, w, h, sway, blown);
}

/**
 * A glass ball adrift in the sky, after the reference: it holds the clouds upside down and throws a dark shadow, with
 * a bright caustic in it, onto nothing. The sky draws it (SkyBackground); this only says where it is. It crosses
 * slowly from left to right and back out, about every four minutes, a little over a third of the way down.
 */
export function orbPose(w: number, h: number, t: number, still: boolean): { x: number; y: number; r: number } {
  const r = Math.min(w, h) * 0.065;
  if (still) return { x: w * 0.36, y: h * 0.3, r };
  const u = ((t / 240 + 0.35) % 1) * 1.5 - 0.25;
  return { x: u * w, y: h * (0.32 + 0.06 * Math.sin(t * 0.05)) + Math.sin(t * 0.4) * r * 0.08, r };
}
