/**
 * What is actually live in a chart today, read the Jyotish way.
 *
 * The old answer to this question was a Western transit: an outer planet in
 * aspect to a natal planet. Because Uranus, Neptune and Pluto move a degree or
 * two a year, the same handful of aspects stayed in orb for months and the
 * readings said "saturn" or "neptune" almost every day. Nothing else in the
 * chart could ever get a word in.
 *
 * A Vedic reading is layered instead, and the layers move at different speeds:
 *
 *   dasha      the chapter — years, then months for the antardasha
 *   gochara    where the grahas are sitting relative to the janma rashi — weeks
 *   drishti    what is looking at what right now — days
 *   dignity    how well placed today's actor is — the flavour on top
 *
 * Every layer is computed. The one that leads on a given day is chosen from the
 * live candidates, weighted by strength and by the drawn card's affinity, with
 * the day's seed breaking ties — so an ordinary week moves through the chart
 * rather than circling one planet.
 */

import type { UserChart } from '../types/astrology';
import type { CardSky } from '../data/card-sky';
import { NAKSHATRA_NAMES } from './astrology-calculator';
import {
  GRAHAS, type Graha, dashaAt, gochara, sadeSatiPhase, hasDrishti,
  dignityOf, isCombust, houseFrom, signOf, navamsaSign, nodePositions,
  type DashaState,
} from './jyotish';

export type SignalKind = 'dasha' | 'gochara' | 'drishti' | 'sade-sati' | 'return';

export interface VedicSignal {
  kind: SignalKind;
  /** The graha doing the acting. */
  actor: Graha;
  /** What it is acting on — a natal graha, or a house from the Moon. */
  target?: Graha;
  /** House counted from the janma rashi, 1–12. */
  houseFromMoon: number;
  /** House counted from the lagna, when a birth time made one available. */
  houseFromLagna?: number;
  favourable: boolean;
  /** What it means in a life, in plain words. */
  description: string;
  /** The astrology itself, named exactly: graha, sign, nakshatra, house. */
  facts: string;
  strength: number;
  /** Why this signal speaks to the drawn card, when it does. */
  cardLink?: string;
}

export interface VedicContext {
  dasha: DashaState | null;
  signals: VedicSignal[];
  lead: VedicSignal | null;
  sadeSati: string | null;
  /** Why the lead speaks to the drawn card; null when nothing live touches it. */
  cardLink: string | null;
  /** When the dasha lords themselves are the card's rulers. */
  chapterLink: string | null;
  /** Dignity of the leading actor in the rashi and the navamsa. */
  leadDignity: { rashi: string; navamsa: string; combust: boolean; retrograde: boolean } | null;
}

/** What each graha is, in the app's register — no practitioner vocabulary. */
export const GRAHA_NATURE: Record<Graha, string> = {
  sun: 'authority, visibility and being met on your own terms',
  moon: 'feeling, comfort and the need to be looked after',
  mercury: 'thinking, talking, lists and deals',
  venus: 'pleasure, beauty, money and being wanted',
  mars: 'drive, anger, nerve and what you will fight for',
  jupiter: 'growth, belief, teachers and generosity',
  saturn: 'time, duty, limits and the slow real work',
  rahu: 'appetite, ambition and the pull toward unfamiliar ground',
  ketu: 'detachment, letting go and boredom with what used to work',
};

/**
 * The twelve houses from the Moon, each as a spread of things it covers.
 *
 * A spread, not one phrase: a fixed phrase per house came back word for word in
 * every reading ("the place of play, making things and what delights you"). The
 * writer is told to pick one of these and show it as a thing in the reader's life.
 */
const HOUSE_FROM_MOON_THEME: Record<number, string> = {
  1: 'the body, the face in the mirror, mood on waking, how they come across, first reactions',
  2: 'money in hand, savings, food and the kitchen table, the family they come from, what they say aloud, things kept',
  3: 'nerve, short trips, siblings and neighbours, messages, the hands, small brave attempts',
  4: 'home, the mother, sleep, rooms and furniture, the car, whether the ground feels steady',
  5: 'play, children, romance, hobbies and art, study for its own sake, luck and gambles',
  6: 'the daily routine, chores, colleagues, health niggles, small rivalries, debts and what grinds',
  7: 'a partner, close one-to-one dealings, contracts, the person across the table, being needed',
  8: 'secrets, shared money, other people\'s resources, sudden changes, what happens out of sight',
  9: 'belief, teachers, long trips, the father, study with a purpose, the long view',
  10: 'work, reputation, a boss, being seen doing the job, ambition in public',
  11: 'friends, groups, income from work, hopes, the wider circle, what is coming in',
  12: 'sleep and dreams, solitude, money going out, faraway places, what is being let go',
};

const DASHA_ARC: Record<Graha, string> = {
  sun: 'a long stretch about standing in their own authority',
  moon: 'a long stretch about feeling, and what the feelings point to',
  mercury: 'a long stretch about the mind and the voice finding their range',
  venus: 'a long stretch about pleasure, closeness, and what they are worth',
  mars: 'a long stretch about will, effort, and picking the right fights',
  jupiter: 'a long stretch about meaning, growth, and what is believed',
  saturn: 'a long stretch about structure, patience, and doing the real work',
  rahu: 'a long stretch about wanting, ambition, and unfamiliar ground',
  ketu: 'a long stretch about letting go and turning inward',
};

const norm360 = (d: number) => ((d % 360) + 360) % 360;

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const nakshatraOf = (lon: number) => NAKSHATRA_NAMES[Math.floor(norm360(lon) / (360 / 27)) % 27];

/** Very small movement over a day means retrograde or stationary. */
function isRetrograde(today: number, tomorrow: number): boolean {
  const delta = norm360(tomorrow - today + 180) - 180;
  return delta < 0;
}

/** Reads as an adjective, so it can sit in front of either kind of period. */
function phaseWord(progress: number): string {
  if (progress < 0.15) return 'newly begun';
  if (progress < 0.45) return 'early';
  if (progress < 0.75) return 'midway';
  return 'ending';
}

/**
 * Everything live in the chart today, strongest first.
 *
 * `transitPositions` are today's sidereal graha longitudes; `seed` is the day's
 * card seed, so the same person on the same day always gets the same lead.
 */
export function buildVedicContext(
  chart: UserChart,
  transitPositions: Record<Graha, number>,
  tomorrowPositions: Record<Graha, number>,
  when: Date,
  seed: number,
  card: CardSky | null = null,
  recentLeads: Graha[] = [],
): VedicContext {
  const natal = chart.grahaPositions;
  const moon = natal.moon;
  const signals: VedicSignal[] = [];

  // ── the chapter ────────────────────────────────────────────────────────────
  const dasha = dashaAt(moon, chart.birthInstant, when);
  if (dasha) {
    const mahaHouse = houseFrom(moon, natal[dasha.maha.lord]);
    signals.push({
      kind: 'dasha',
      actor: dasha.antar.lord,
      target: dasha.maha.lord,
      houseFromMoon: mahaHouse,
      favourable: true,
      strength: 26,
      facts: `${dasha.maha.lord} mahadasha (${phaseWord(dasha.mahaProgress)}), ${dasha.antar.lord} antardasha (${phaseWord(dasha.antarProgress)})`,
      description:
        `${phaseWord(dasha.mahaProgress)}, ${DASHA_ARC[dasha.maha.lord]}, ` +
        `with ${GRAHA_NATURE[dasha.antar.lord]} running the current sub-chapter. ` +
        `the chapter's theme keeps surfacing in the house of ${HOUSE_FROM_MOON_THEME[mahaHouse]}`,
    });
  }

  // ── where the grahas are sitting ───────────────────────────────────────────
  const positions = gochara(transitPositions, moon);
  for (const p of positions) {
    // The Moon changes sign every two and a bit days; too fast to lead a reading.
    if (p.graha === 'moon') continue;
    // Slow grahas sit in a sign for months, so they carry more weight — but only
    // slightly. Weighted heavily they crowd out every faster graha and the
    // reading goes back to naming the same two planets all year.
    const slow = p.graha === 'saturn' || p.graha === 'jupiter' || p.graha === 'rahu' || p.graha === 'ketu';
    signals.push({
      kind: 'gochara',
      actor: p.graha,
      houseFromMoon: p.houseFromMoon,
      houseFromLagna: chart.birthTime
        ? houseFrom(chart.ascendantLongitude, transitPositions[p.graha])
        : undefined,
      favourable: p.favourable,
      strength: (slow ? 13 : 11) + (p.favourable ? 0 : 3),
      facts:
        `${p.graha} is transiting ${signOf(transitPositions[p.graha])} (${nakshatraOf(transitPositions[p.graha])} nakshatra), ` +
        `the ${ORD[p.houseFromMoon]} house from their moon` +
        (chart.birthTime ? ` and the ${ORD[houseFrom(chart.ascendantLongitude, transitPositions[p.graha])]} from their lagna` : ''),
      description:
        `${GRAHA_NATURE[p.graha]}, in the house that covers ${HOUSE_FROM_MOON_THEME[p.houseFromMoon]} (pick one of these and show it as a thing in their life; never list them)` +
        (p.favourable ? ', and it has room to work there' : ', where it tends to chafe'),
    });
  }

  // ── what is looking at what ────────────────────────────────────────────────
  for (const actor of GRAHAS) {
    for (const target of GRAHAS) {
      if (!hasDrishti(actor, transitPositions[actor], natal[target])) continue;
      // Everything aspects the 7th, so a bare 7th glance is background noise;
      // the special drishti are what a reading would actually remark on.
      const special = houseFrom(transitPositions[actor], natal[target]) !== 7;
      signals.push({
        kind: 'drishti',
        actor,
        target,
        houseFromMoon: houseFrom(moon, natal[target]),
        favourable: !['saturn', 'mars', 'rahu', 'ketu'].includes(actor),
        strength: special ? 12 : 7,
        facts:
          `${actor}, transiting ${signOf(transitPositions[actor])}, casts its ${ORD[houseFrom(transitPositions[actor], natal[target])]}-house aspect ` +
          `onto their natal ${target} in ${signOf(natal[target])} (the ${ORD[houseFrom(moon, natal[target])]} from their moon)`,
        description:
          `${GRAHA_NATURE[actor]} has its attention on ${GRAHA_NATURE[target]}`,
      });
    }
  }

  // ── the named one ──────────────────────────────────────────────────────────
  const sadeSati = sadeSatiPhase(transitPositions.saturn, moon);
  if (sadeSati) {
    signals.push({
      kind: 'sade-sati',
      actor: 'saturn',
      houseFromMoon: houseFrom(moon, transitPositions.saturn),
      favourable: false,
      strength: 24,
      facts: `sade sati, ${sadeSati} phase: saturn transiting ${signOf(transitPositions.saturn)}, the ${ORD[houseFrom(moon, transitPositions.saturn)]} from their moon`,
      description:
        sadeSati === 'rising'
          ? 'the long saturn passage over the emotional ground has begun — things are being quietly stripped back before anything is rebuilt'
          : sadeSati === 'peak'
          ? 'the long saturn passage is directly overhead — the heaviest and most clarifying stretch of it'
          : 'the long saturn passage is moving off — the weight is lifting, and what held is now visible',
    });
  }

  // ── returns ────────────────────────────────────────────────────────────────
  for (const graha of GRAHAS) {
    const separation = Math.abs(norm360(transitPositions[graha] - natal[graha] + 180) - 180);
    if (separation > 3) continue;
    signals.push({
      kind: 'return',
      actor: graha,
      target: graha,
      houseFromMoon: houseFrom(moon, natal[graha]),
      favourable: true,
      strength: 20,
      facts: `${graha} return: transiting ${graha} is within 3° of their natal ${graha} in ${signOf(natal[graha])}`,
      description: `${GRAHA_NATURE[graha]} has come back to exactly where it stood at their birth — a cycle closing and restarting`,
    });
  }

  // ── pick the lead ──────────────────────────────────────────────────────────
  // The dasha is deliberately excluded here. It is the chapter, reported on its
  // own every day, and it outscored everything else by construction — leading
  // with it would reproduce exactly the bug this module exists to fix, with the
  // dasha lord playing the part Saturn used to.
  // The card leads. A signal that touches the card's ruling graha or moves through its
  // sign is what the reading is about; strength and the day's seed only decide between
  // signals that are equally tied to the card, or between untied ones when nothing is.
  const cardGrahas = new Set(card?.grahas ?? []);
  const cardSigns = new Set(card?.signs ?? []);
  const linkOf = (s: VedicSignal): { link: string; bonus: number } => {
    if (!card) return { link: '', bonus: 0 };
    const reasons: string[] = [];
    let bonus = 0;
    const actorSign = signOf(transitPositions[s.actor]);
    if (cardGrahas.has(s.actor)) {
      bonus += 22;
      // a sign card's label already says "ruled by X"; don't say it twice
      reasons.push(card.label.includes('ruled by') ? `this card is ${card.label}` : `this card is ${card.label}, and ${s.actor} is its ruler`);
    } else if (s.target && cardGrahas.has(s.target)) {
      bonus += 16;
      reasons.push(`this card is ${card.label}; ${s.actor} is acting on their natal ${s.target}, the card's ruler`);
    }
    if (cardSigns.has(actorSign)) {
      bonus += 14;
      reasons.push(`${s.actor} is moving through ${actorSign}, this card's own sign`);
    }
    if (s.target && cardSigns.has(signOf(natal[s.target]))) {
      bonus += 6;
      reasons.push(`their natal ${s.target} sits in ${signOf(natal[s.target])}, this card's own sign`);
    }
    return { link: reasons.join('; '), bonus };
  };

  const scored = signals
    .filter(s => s.kind !== 'dasha')
    .map((s, i) => {
      const { link, bonus } = linkOf(s);
      if (link) s.cardLink = link;
      let score = s.strength + bonus;
      // A graha that also rules the current chapter is more meaningful today.
      if (dasha && (s.actor === dasha.maha.lord || s.actor === dasha.antar.lord)) score += 5;
      // Deterministic jitter: an ordinary week still walks around the chart, but it
      // is narrow once the card has a real link, so the link is never shuffled away.
      score += Math.abs(Math.sin(seed * 997 + i * 31)) * (link ? 6 : 16);
      return { s, score };
    })
    .sort((a, b) => b.score - a.score);

  // A planet that led recent readings steps back, so the same slow transit (saturn
  // sits in one sign for years) doesn't open every reading. It only gives way to
  // another factor that also touches the card, never to an unrelated one: losing the
  // card link is worse than repeating a planet. Led once lately, it gives way to a
  // close runner-up; led twice or more, to any other link.
  const top = scored[0];
  if (top) {
    const times = recentLeads.filter(g => g === top.s.actor).length;
    if (times) {
      const alt = scored.find(x =>
        x.s.actor !== top.s.actor && !recentLeads.includes(x.s.actor) && (!!x.s.cardLink || !top.s.cardLink),
      );
      if (alt && (times >= 2 || top.score - alt.score < 14)) {
        scored.splice(scored.indexOf(alt), 1);
        scored.unshift(alt);
      }
    }
  }

  const lead = scored[0]?.s ?? null;

  const leadDignity = lead
    ? {
        rashi: dignityOf(lead.actor, transitPositions[lead.actor]),
        navamsa: navamsaSign(transitPositions[lead.actor]),
        combust: isCombust(lead.actor, transitPositions[lead.actor], transitPositions.sun),
        retrograde: isRetrograde(transitPositions[lead.actor], tomorrowPositions[lead.actor]),
      }
    : null;

  const chapterLords = dasha ? [dasha.maha.lord, dasha.antar.lord].filter(g => cardGrahas.has(g)) : [];
  const chapterLink = card && dasha && chapterLords.length
    ? `the card's ruler ${chapterLords.join(' and ')} is also running their current ${chapterLords.includes(dasha.maha.lord) ? 'mahadasha' : 'antardasha'}`
    : null;

  return {
    dasha,
    cardLink: lead?.cardLink ?? null,
    chapterLink,
    // Ranked, minus the dasha — callers wanting the chapter read `dasha`.
    signals: scored.map(x => x.s),
    lead,
    sadeSati,
    leadDignity,
  };
}

/**
 * The block of context handed to the writer.
 *
 * Exact first (graha, sign, nakshatra, house), then what it means in a life, so the
 * reading can name the real sky and still say it plainly. The card's link to the
 * sky is stated outright: it is the spine of the reading.
 */
export function describeVedicContext(ctx: VedicContext, chart: UserChart, cardName: string, card: CardSky | null): string {
  const lines: string[] = [];

  if (card) lines.push(`${cardName} belongs to ${card.label} in the traditional tarot correspondences.`);

  if (ctx.lead) {
    lines.push(`\nToday's lead factor (the one to write about):\n- exactly: ${ctx.lead.facts}\n- in a life: ${ctx.lead.description}`);
    if (ctx.cardLink) lines.push(`- why it speaks to the card: ${ctx.cardLink}`);
    else lines.push(`- nothing live touches this card's ruler or sign directly today; connect the card to this factor through meaning instead, and say so honestly`);
    if (ctx.leadDignity) {
      const d = ctx.leadDignity;
      if (d.rashi !== 'neutral') lines.push(`- ${ctx.lead.actor} is ${d.rashi === 'own sign' ? 'in its own sign' : d.rashi} there`);
      if (d.combust) lines.push(`- ${ctx.lead.actor} is combust (too close to the sun to be seen clearly)`);
      if (d.retrograde) lines.push(`- ${ctx.lead.actor} is retrograde (revisiting rather than advancing)`);
    }
  }

  if (ctx.dasha) {
    lines.push(
      `\nThe chapter they are living in:\n- exactly: ${ctx.dasha.maha.lord} mahadasha (${phaseWord(ctx.dasha.mahaProgress)}), ${ctx.dasha.antar.lord} antardasha (${phaseWord(ctx.dasha.antarProgress)})` +
        `\n- in a life: ${DASHA_ARC[ctx.dasha.maha.lord]}, with ${GRAHA_NATURE[ctx.dasha.antar.lord]} in the foreground of it lately`,
    );
    if (ctx.chapterLink) lines.push(`- ${ctx.chapterLink}`);
  }

  const supporting = ctx.signals.slice(1, 3).map(s => `- ${s.facts}${s.cardLink ? ` (also touches the card: ${s.cardLink})` : ''}`);
  if (supporting.length) lines.push(`\nAlso live, use only if it sharpens the point:\n${supporting.join('\n')}`);

  return lines.join('\n');
}

export { nodePositions, signOf };
