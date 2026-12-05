/**
 * Checks a written reading for the slips the prompt asks against and does not
 * always prevent. It only finds problems; it never rewrites. The reading route
 * sends what it finds back to the model for one revision (see insightFrom in
 * app/api/calculate-transit/route.ts), because fixing wording in code means
 * guessing at meaning (see the note at the top of lib/utils/humanise.ts).
 *
 * Every rule here has to be cheap to be wrong about: a false alarm costs one
 * extra model call, a miss costs a reading that reads like a machine.
 */

import type { Graha } from './jyotish';
import { GRAHAS } from './jyotish';

/** Words and phrases the voice never uses, matched whole and case-insensitively. */
const BANNED: string[] = [
  'notice', 'notices', 'noticed', 'noticing',
  'sit with', 'sitting with', 'sit in',
  'journey', 'navigate', 'navigating', 'embrace', 'embracing', 'explore', 'exploring',
  'delve', 'unpack', 'lean into', 'hold space', 'invitation', 'invites you',
  'resonate', 'resonates', 'tapestry', 'profound', 'brackish',
  'the part of you', 'something in you', 'a reminder that',
  'deep breath', 'breathe deeply', 'journal', 'journaling', 'gratitude',
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BANNED_RE = new RegExp(`\\b(${BANNED.map(escape).join('|')})\\b`, 'gi');

/** "not enemies but...", "isn't X, it's Y", "not just X but Y": a sentence built on a correction. */
const CORRECTION_RE = /\b(?:not\s+(?:just\s+|only\s+|simply\s+)?[^.,;]{1,40}?,?\s+but\b|isn't\s+[^.,;]{1,40}?,\s*it's\b|is not\s+[^.,;]{1,40}?,\s*it is\b)/i;

/**
 * Works the model reaches for first, every time. The prompt lists them as off limits
 * (see OBVIOUS_WORKS_PROMPT) and the check sends a reading back if one appears.
 * Each entry is [how the prompt names it, lowercase phrases that match it in a reading].
 */
export const OBVIOUS_WORKS: [string, string[]][] = [
  ["Hokusai's Great Wave", ['great wave', 'wave off kanagawa']],
  ["Dalí's The Persistence of Memory", ['persistence of memory', 'melting clock', 'soft watches']],
  ["Van Gogh's Starry Night", ['starry night']],
  ["Munch's The Scream", ['the scream']],
  ["Vermeer's Girl with a Pearl Earring", ['pearl earring']],
  ["Monet's water lilies", ['water lilies', 'water lily']],
  ["the Mona Lisa", ['mona lisa']],
  ["Raga Yaman", ['yaman']],
  ["Satie's Gymnopédies", ['gymnopédie', 'gymnopedie', 'gymnopédies', 'gymnopedies']],
  ["Debussy's Clair de lune", ['clair de lune']],
  ["Pachelbel's Canon", ['pachelbel']],
  ["Bach's cello suites", ['cello suite']],
  ["Arvo Pärt's Spiegel im Spiegel", ['spiegel im spiegel']],
  ["Rumi's The Guest House", ['guest house']],
  ["Mary Oliver's Wild Geese or The Summer Day", ['wild geese', 'the summer day', 'mary oliver']],
  ["Bashō's frog haiku", ['old pond']],
  ["Rilke's Letters to a Young Poet", ['letters to a young poet']],
  ["The Little Prince", ['little prince']],
  ["Spirited Away", ['spirited away']],
  ["My Neighbor Totoro", ['totoro']],
  ["Studio Ghibli films in general", ['ghibli']],
  ["kintsugi", ['kintsugi']],
  ["the Japanese tea ceremony", ['tea ceremony']],
  ["Sisyphus", ['sisyphus']],
  ["Icarus", ['icarus']],
];

export const OBVIOUS_WORKS_PROMPT = OBVIOUS_WORKS.map(([name]) => name).join('; ');

/**
 * Images the model keeps reaching for in the main reading, once it was told to start
 * from a thing or a room. Same idea as OBVIOUS_WORKS: named in the prompt as off
 * limits, and a reading that uses one anyway is sent back. Add to it when a new
 * one starts showing up in reading after reading.
 */
export const STOCK_IMAGES: [string, string[]][] = [
  ['a half-finished thing', ['half-finished', 'half finished', 'unfinished thing']],
  ['a drawer that sticks', ['drawer that sticks', 'sticking drawer', 'drawer sticks']],
  ['a damp patch', ['damp patch']],
  ['a kettle', ['kettle']],
  ['the kitchen table', ['kitchen table']],
  ['a sketchbook', ['sketchbook']],
  ['things done or made "for no reason"', ['for no reason']],
  ['a guitar', ['guitar']],
  ['the light turning, or the hour the light changes', ['the light turns', 'light changes', 'light turning']],
  ['a cooling cup of tea or coffee', ['cooling tea', 'cooling coffee', 'tea going cold', 'coffee going cold', 'cold tea', 'cold coffee']],
];

export const STOCK_IMAGES_PROMPT = STOCK_IMAGES.map(([name]) => name).join('; ');

export interface ReadingToCheck {
  insight: string;
  forToday: string;
  carry?: string;
}

/**
 * The problems in a reading, each as an instruction the model can act on.
 * Empty when the reading is clean.
 *
 * `rulers` are the grahas that really rule the drawn card (lib/data/card-sky.ts).
 */
export function readingProblems(r: ReadingToCheck, rulers: Graha[]): string[] {
  const problems: string[] = [];

  for (const [field, text] of [['insight', r.insight], ['forToday', r.forToday], ['carry', r.carry ?? '']] as const) {
    const hits = [...new Set((text.match(BANNED_RE) ?? []).map((w) => w.toLowerCase()))];
    if (hits.length) problems.push(`"${field}" uses ${hits.map((w) => `"${w}"`).join(', ')}, which the voice never uses. Say it in other, plainer words.`);
    const corr = text.match(CORRECTION_RE);
    if (corr) problems.push(`"${field}" has a sentence built on a correction ("${corr[0].trim()}"). Say the true thing directly instead.`);
  }

  // one work only: "x, or just y", "x or y"
  if (/\bor\b/i.test(r.forToday)) {
    problems.push('"forToday" uses "or". Name exactly one work and one thing to do, with no alternatives.');
  }

  // the model changing its mind mid-sentence: "read x? no, read y", "actually, ..."
  if (/\?\s*no\b|\bactually\b|\bon second thought\b/i.test(r.forToday)) {
    problems.push('"forToday" changes its mind partway ("? no", "actually"). Choose one work and write it once, cleanly.');
  }
  // two quoted titles means two works
  const titles = r.forToday.match(/(?:^|[\s(])['"‘“][^'"’”]{3,}['"’”](?=[\s,.;:)]|$)/g) ?? [];
  if (titles.length > 1) {
    problems.push(`"forToday" names ${titles.length} works (${titles.map((t) => t.trim()).join(', ')}). Name exactly one.`);
  }

  // step 3 of the prompt: one ordinary situation, offered as a possibility.
  // Without it the reading stays in the sky and never reaches the person's day.
  if (!/\b(it may|it might|there may|there might|this may|this might|that may|that might|you may|you might|could look like|may show up|might show up|perhaps)\b/i.test(r.insight)) {
    problems.push('"insight" never says where this could show up in their day. Add one sentence with one ordinary situation (at work, at home, with money, with a person, at night), offered as a possibility: "it may look like ..." or "you might catch yourself ...". Keep the rest as it is and stay within 90 words.');
  }

  // the model's own stock images
  const ins = r.insight.toLowerCase();
  const stock = STOCK_IMAGES.filter(([, phrases]) => phrases.some((ph) => new RegExp(`\\b${escape(ph)}\\b`).test(ins))).map(([name]) => name);
  if (stock.length) {
    problems.push(`"insight" uses ${stock.join(', ')}, which every reading has been using. Find a different object or moment from their actual life for that sentence, and keep the rest.`);
  }

  // the obvious picks
  const ft = r.forToday.toLowerCase();
  const obvious = OBVIOUS_WORKS.filter(([, phrases]) => phrases.some((ph) => new RegExp(`\\b${escape(ph)}\\b`).test(ft))).map(([name]) => name);
  if (obvious.length) {
    problems.push(`"forToday" uses ${obvious.join(', ')}, which is on the list of obvious picks. Choose a different, less expected work of the same kind and rewrite the thing to do around it.`);
  }

  // A planet named as the card's ruler must be one of its real rulers.
  const insight = r.insight.toLowerCase();
  const claimed = new Set<Graha>();
  const g = GRAHAS.join('|');
  // only the planet directly in front of "rules", or named as "ruler X" / "X, its ruler":
  // "the moon, and saturn rules the star" claims saturn, not the moon
  const claims = [
    new RegExp(`\\b(${g})\\s+(?:also\\s+|itself\\s+)?rules?\\b`, 'g'),
    new RegExp(`\\bruler,?\\s+(${g})\\b`, 'g'),
    new RegExp(`\\b(${g}),\\s+(?:its|the card's|this card's)\\s+ruler\\b`, 'g'),
  ];
  for (const re of claims) for (const m of insight.matchAll(re)) claimed.add(m[1] as Graha);
  const wrong = [...claimed].filter((c) => !rulers.includes(c));
  if (rulers.length && wrong.length) {
    problems.push(`"insight" says ${wrong.join(' and ')} rules this card, but its ruler is ${rulers.join(' and ')}. Use the "why it speaks to the card" line as given.`);
  }
  // a sign never "rules" a card in how this app says it
  if (/\b(aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces)(?:,?\s+the\s+sign)?(?:\s+that)?\s+rules?\b/i.test(insight)) {
    problems.push('"insight" says a sign rules the card. Signs do not rule cards here: a card belongs to a sign, and a planet rules it. Use the "why it speaks to the card" line as given.');
  }

  return problems;
}
