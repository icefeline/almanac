/**
 * Where each card lives in the sky.
 *
 * The standard tarot-astrology correspondences (the Golden Dawn's, which most
 * modern decks inherit): every major arcana card is a planet, a sign or an
 * element; the numbered minors 2–10 are each a ten-degree decan, written as a
 * planet in a sign; aces are their element; courts are a sign of their element
 * by quality.
 *
 * Translated into the nine grahas the app reads the chart with. Two calls are
 * this app's own, because Jyotish has no outer planets:
 *   - the Fool (air, Uranus in modern decks) → rahu: hunger for unfamiliar ground
 *   - the Hanged Man (water, Neptune) and Judgement (fire, Pluto) → ketu: release,
 *     surrender, the thing already ending
 *
 * The reading uses this to choose which live factor in the reader's chart to
 * talk about: the one that touches the card's ruler or its sign.
 */

import type { ZodiacSign } from '../types/astrology';
import type { Graha } from '../utils/jyotish';

export interface CardSky {
  /** The grahas the card belongs to, strongest first. */
  grahas: Graha[];
  /** The signs the card belongs to, if any. */
  signs: ZodiacSign[];
  /** How a reader would say it: "saturn in libra", "aquarius, ruled by saturn". */
  label: string;
}

/** Vedic sign lords. */
export const SIGN_LORD: Record<ZodiacSign, Graha> = {
  aries: 'mars', taurus: 'venus', gemini: 'mercury', cancer: 'moon',
  leo: 'sun', virgo: 'mercury', libra: 'venus', scorpio: 'mars',
  sagittarius: 'jupiter', capricorn: 'saturn', aquarius: 'saturn', pisces: 'jupiter',
};

const planet = (g: Graha, why?: string): CardSky => ({ grahas: [g], signs: [], label: why ?? g });
const sign = (s: ZodiacSign): CardSky => ({ grahas: [SIGN_LORD[s]], signs: [s], label: `${s}, ruled by ${SIGN_LORD[s]}` });
const decan = (g: Graha, s: ZodiacSign): CardSky => ({
  grahas: g === SIGN_LORD[s] ? [g] : [g, SIGN_LORD[s]],
  signs: [s],
  label: `${g} in ${s}`,
});

const MAJORS: CardSky[] = [
  planet('rahu', 'air, read here as rahu'), // 0 fool
  planet('mercury'), // 1 magician
  planet('moon'), // 2 high priestess
  planet('venus'), // 3 empress
  sign('aries'), // 4 emperor
  sign('taurus'), // 5 hierophant
  sign('gemini'), // 6 lovers
  sign('cancer'), // 7 chariot
  sign('leo'), // 8 strength
  sign('virgo'), // 9 hermit
  planet('jupiter'), // 10 wheel of fortune
  sign('libra'), // 11 justice
  planet('ketu', 'water, read here as ketu'), // 12 hanged man
  sign('scorpio'), // 13 death
  sign('sagittarius'), // 14 temperance
  sign('capricorn'), // 15 devil
  planet('mars'), // 16 tower
  sign('aquarius'), // 17 star
  sign('pisces'), // 18 moon
  planet('sun'), // 19 sun
  planet('ketu', 'fire, read here as ketu'), // 20 judgement
  planet('saturn'), // 21 world
];

// The decans, 2 through 10, for each suit.
const DECANS: Record<string, [Graha, ZodiacSign][]> = {
  wands: [
    ['mars', 'aries'], ['sun', 'aries'], ['venus', 'aries'],
    ['saturn', 'leo'], ['jupiter', 'leo'], ['mars', 'leo'],
    ['mercury', 'sagittarius'], ['moon', 'sagittarius'], ['saturn', 'sagittarius'],
  ],
  cups: [
    ['venus', 'cancer'], ['mercury', 'cancer'], ['moon', 'cancer'],
    ['mars', 'scorpio'], ['sun', 'scorpio'], ['venus', 'scorpio'],
    ['saturn', 'pisces'], ['jupiter', 'pisces'], ['mars', 'pisces'],
  ],
  swords: [
    ['moon', 'libra'], ['saturn', 'libra'], ['jupiter', 'libra'],
    ['venus', 'aquarius'], ['mercury', 'aquarius'], ['moon', 'aquarius'],
    ['jupiter', 'gemini'], ['mars', 'gemini'], ['sun', 'gemini'],
  ],
  pentacles: [
    ['jupiter', 'capricorn'], ['mars', 'capricorn'], ['sun', 'capricorn'],
    ['mercury', 'taurus'], ['moon', 'taurus'], ['saturn', 'taurus'],
    ['sun', 'virgo'], ['venus', 'virgo'], ['mercury', 'virgo'],
  ],
};

// Each element's signs by quality: cardinal, fixed, mutable.
const ELEMENT: Record<string, { name: string; signs: [ZodiacSign, ZodiacSign, ZodiacSign] }> = {
  wands: { name: 'fire', signs: ['aries', 'leo', 'sagittarius'] },
  cups: { name: 'water', signs: ['cancer', 'scorpio', 'pisces'] },
  swords: { name: 'air', signs: ['libra', 'aquarius', 'gemini'] },
  pentacles: { name: 'earth', signs: ['capricorn', 'taurus', 'virgo'] },
};

export function cardSky(cardId: string): CardSky | null {
  const dash = cardId.indexOf('-');
  if (dash < 0) return null;
  const suit = cardId.slice(0, dash);
  const rank = cardId.slice(dash + 1);

  if (suit === 'major') return MAJORS[Number(rank)] ?? null;

  const el = ELEMENT[suit];
  if (!el) return null;

  const n = Number(rank);
  if (n >= 2 && n <= 10) {
    const [g, s] = DECANS[suit][n - 2];
    return decan(g, s);
  }

  // queens are the cardinal sign, kings the fixed, knights the mutable
  const [cardinal, fixed, mutable] = el.signs;
  if (rank === 'queen') return sign(cardinal);
  if (rank === 'king') return sign(fixed);
  if (rank === 'knight') return sign(mutable);

  // aces and pages are the whole element
  const lords = [...new Set(el.signs.map((s) => SIGN_LORD[s]))];
  return { grahas: lords, signs: [...el.signs], label: `the ${el.name} signs (${el.signs.join(', ')})` };
}
