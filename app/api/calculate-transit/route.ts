import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import {
  calculateNatalChart, calculateActiveTransits, getDominantTransit, grahaPositionsAt, getRetrogradePlanets,
} from '@/lib/utils/astrology-calculator';
import { buildVedicContext, describeVedicContext } from '@/lib/utils/vedic-signal';
import { cardSky } from '@/lib/data/card-sky';
import { readingProblems, OBVIOUS_WORKS_PROMPT, STOCK_IMAGES_PROMPT } from '@/lib/utils/reading-check';
import type { Graha } from '@/lib/utils/jyotish';
import { getCardArchetype, cardArchetypes } from '@/lib/data/card-archetypes';
import { sanitizeText, isValidDate, isValidTime } from '@/lib/utils/validate';
import { skyFor } from '@/lib/utils/sky';
import { zoneForCoordinates } from '@/lib/utils/birth-instant';


import { humaniseFields } from '@/lib/utils/humanise';

/**
 * The sky where the reader is.
 *
 * `here` comes from the browser and is therefore untrusted: anything that isn't
 * a real coordinate pair is treated as absent, which costs the two sun rows and
 * nothing else. The zone is derived from the same coordinates so the times are
 * printed on the reader's own clock.
 */
function readerSky(at: Date, here: unknown) {
  const coords = here as { latitude?: unknown; longitude?: unknown } | null | undefined;
  const latitude = Number(coords?.latitude);
  const longitude = Number(coords?.longitude);

  const usable =
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
    !(latitude === 0 && longitude === 0);

  // Moon phase needs no location, so an unlocated reader still gets that row.
  if (!usable) return skyFor(at, 0, 0, null);

  return skyFor(at, latitude, longitude, zoneForCoordinates(latitude, longitude));
}

interface ClaudeInsight {
  keyPhrase: string;
  insight: string;
  forToday: string;
  carry: string;
  memoryNote: string;
}

/**
 * Keeps whole sentences up to a word budget. The first sentence is always kept,
 * even if it alone is over, because a clipped half-sentence reads worse than a
 * long one. Anything after the budget is dropped.
 */
function clipToSentences(text: string, maxWords: number): string {
  // Split after sentence punctuation that is followed by a space. A split never drops
  // text; the old match() did, silently losing everything before a full stop with no
  // space after it ("gymnopédie no.1", "op.28"), which a named work often has.
  const sentences = text.trim().split(/(?<=[.!?])\s+/);
  const kept: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const n = sentence.trim().split(/\s+/).filter(Boolean).length;
    if (kept.length > 0 && words + n > maxWords) break;
    kept.push(sentence.trim());
    words += n;
  }
  return kept.join(' ');
}

async function generateClaudeInsight(
  cardId: string,
  isReversed: boolean,
  memoryNotes: string[],
  recentCards: string[],
  sunSign: string,
  moonSign: string,
  nakshatraName: string,
  hasBirthTime: boolean,
  hasBirthLocation: boolean,
  vedicContext: string,
  retrogrades: string[],
): Promise<ClaudeInsight | null> {
  const cardArchetype = getCardArchetype(cardId, isReversed);
  if (!cardArchetype) return null;

  const orientation = isReversed ? 'reversed' : 'upright';
  const cardName = cardArchetypes[cardId]?.name || cardId;
  const coreThemes = cardArchetype.coreThemes.join(', ');
  const emotionalTone = cardArchetype.emotionalTone;

  // The exercise inside "for today" follows the card's own territory: swords are the
  // mind, cups the feelings, wands energy and drive, pentacles the body, money and the
  // house. The medium is drawn at random, because left alone the model reaches for the
  // same few exercises every day.
  const ACTION_TERRITORY: Record<string, string> = {
    swords: 'the mind: thoughts, words, doubts, decisions. play with thinking itself: rename it, argue with it, cut it, put it in order, say it in another voice',
    cups: 'feelings and the people around them: mood, closeness, memory, grief. make a feeling physical or shared: give, taste, listen, put it somewhere outside yourself',
    wands: 'energy, drive, anger and making things. make it kinetic or a little reckless: a dare, a mess made on purpose, something tried badly, something on a timer',
    pentacles: 'the body, money, food, the house and work. make it tactile and practical: handle, count, cook, move, clean, mend, carry',
  };
  const suitName = cardId.slice(0, cardId.indexOf('-'));
  const territory =
    ACTION_TERRITORY[suitName] ??
    'whichever of the four territories (mind, feeling, energy, body) this reading is closest to';
  const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];
  const actionMedium = pick([
    'a piece of paper', 'your own voice', 'an object already within reach', 'another person',
    'a timer', 'the phone in your hand', 'your hands', 'a particular place in the room or house',
  ]);
  // Old and new on purpose: left alone the model reaches for famous classics.
  const workKind = pick([
    // modern media
    'a song released in the last thirty years', 'an album, or one track from it', 'a film or a single scene from one',
    'an episode of a tv series', 'an animated film or series', 'a music video', 'a video game, or one moment in it',
    'a comic, manga or graphic novel', 'a photograph or photo series', 'a contemporary artwork or installation',
    'a podcast episode or recorded talk', 'a building or public space',
    // older forms
    'a piece of music from before 1950', 'a painting', 'a poem', 'a novel or short story', 'an essay',
    'a myth or folk tale', 'a craft or ritual practice from a named tradition', 'a dish or recipe from a named tradition',
  ]);
  const era = pick(['made in the last ten years', 'made since 1990', 'from the twentieth century', 'from any era']);
  // How the paragraph opens and moves. Without this every reading came out in the
  // order the steps are listed: planet, house, card, situation.
  const opening = pick([
    'open on an object in their life where this could be sitting (something on a shelf, in a bag, in a drawer, on a screen), and let the sky come in after it',
    'open on a moment: an hour of the day, a room, a small scene where this could show up, then say what in the sky is behind it',
    'open on how long this has been going on, or how it is turning, then bring in the card',
    'open on the planet and where it is, plainly, then move straight into their life',
    'open on the card and what it belongs to, then on the planet that is moving through it now',
  ]);
  const sentencePlan = pick([
    'one long sentence that winds and lands on a small exact detail, then one short one',
    'three sentences, the middle one long and the last short',
    'two long sentences',
    'a short sentence, a long one, a short one',
  ]);

  let memoryContext = '';
  if (memoryNotes.length > 0 || recentCards.length > 0) {
    memoryContext = `Background on this person, to make the reading specific to them. You may say plainly that a pattern keeps showing up ("the second cups card this week"). Do not pretend to remember conversations and never quote a note back.
${memoryNotes.length > 0 ? `Recent patterns:\n${memoryNotes.map(n => `- ${n}`).join('\n')}` : ''}
${recentCards.length > 0 ? `Cards drawn recently: ${recentCards.join(', ')}` : ''}

`;
  }

  const dataNote = !hasBirthTime
    ? 'No birth time was given, so there is no lagna; houses are counted from the moon only. Do not mention a rising sign.'
    : '';

  const prompt = `${memoryContext}You write the personal reading for a daily tarot app called slow garden. The reader has drawn a card, and their birth chart is read the Vedic way (sidereal, Lahiri). Your job is to show them where this card meets their sky today, and what that could look like in their life.

THE READING HAS ONE SPINE: the link between the card and one live factor in their chart. It is given to you below, worked out already. Build the reading on it:
1. Name the factor exactly, once, in plain words a non-astrologer can follow. Say the graha, where it is (sign or nakshatra), and which house from their moon, e.g. "saturn moving through aquarius, your tenth house from the moon". Do not use the words gochara, drishti or bhava; mahadasha and antardasha are fine with a few words of meaning.
2. Say in one sentence why this card and this factor belong together. Use the "why it speaks to the card" line given below almost word for word. Do not work out rulerships yourself or reword which planet rules what; the line is already correct.
3. Make it concrete: one ordinary situation where this could show up for them today or this week, at work, at home, with money, with a person, at night. Offer it as a possibility ("it may look like ...", "you might catch yourself ..."). Never invent a specific person, message or event.
4. If the chapter (their dasha) also touches the card, you may use it to say why this lands harder right now. Otherwise leave it out.

The test: if this reading could be pasted under a different card or a different chart, it is too vague. Rewrite it.

Voice:
- lowercase, British spelling, no em dashes, no questions
- write like a literary novelist, not a horoscope. Concrete things carry it: objects, rooms, light, the hour of the day, weather, a particular thing on a table. Let a sentence run long and end on something small and exact. Keep the sky inside the sentence instead of announcing it. A quiet sense that this has been coming for a while is welcome
- the images every reading has already used, so never these: ${STOCK_IMAGES_PROMPT}. Reach for something particular to the house and the planet in play
- plain words all the same: no ornament for its own sake, no mystical vocabulary, nothing that sounds like a greeting card
- the hint lines below are notes for you, not text. Never reuse their wording ("time, duty, limits and the slow real work", a house's list of themes); say it your own way, through one thing in their life
- reflection, not prediction or advice: "may" and "might", never "will" or "should"
- do not restate the card's meaning; they have just read it. Use it only as the link
- none of these: journey, navigate, embrace, explore, delve, unpack, lean into, hold space, sit with, notice, invitation, resonate, shift (as an abstract noun), tapestry, profound, the part of you, something in you, a reminder that, it's not X it's Y
- no groups of three, no trailing "-ing" clauses that comment on the sentence, no ending on reassurance

${dataNote}

The reader:
- janma nakshatra: ${nakshatraName}; moon sign: ${moonSign}; sun sign: ${sunSign} (all sidereal)
- card drawn: ${cardName} (${orientation}); its themes: ${coreThemes}; its tone: ${emotionalTone}
${retrogrades.length ? `- retrograde right now: ${retrogrades.join(', ')}\n` : ''}
Their sky today:
${vedicContext}

Return a JSON object with exactly these five fields:

"keyPhrase": 3 to 5 words, lowercase. A headline that could only come from this card meeting this factor.

"insight": at most 90 words, ${sentencePlan}. All of steps 1 to 3 above (step 4 only if it earns its place), in whatever order the opening needs: ${opening}.

"forToday": at most 55 words, one short paragraph. A single small thing to do today that is built around one real work of human culture: this time, ${workKind}. Name exactly one work, with its maker or tradition, never two and never "or". Only name something you are certain exists. The verb must suit the work: you listen to a song or a podcast, watch a scene, play a level, look at a picture, read a poem or a story, cook or taste a dish; for a long epic or a myth, name one episode and say read it or tell it to yourself. Choose a work ${era} where the kind allows it, from anywhere in the world, and skip the obvious pick: a less-famous work by someone well known, or a real work by someone less known, is better than the first thing that comes to mind. Never use any of these, they are everyone's first pick: ${OBVIOUS_WORKS_PROMPT}. For a film, series, game or album, point at one scene, episode, level or track. The thing to do happens with or around the work (while it plays, standing in front of it, after reading a few lines), takes under ten minutes, and belongs to the card's territory: ${territory}. Build it around ${actionMedium}. Make it a little playful and oddly precise (a number, a duration, a particular object). Say in a few words what to look or listen for in the work, tied to today's reading. Never a tarot or astrology resource or a self-help book, and nothing that sounds like wellness advice (breathing, journaling, gratitude, walks).

"carry": 2 to 6 words, lowercase. A phrase to turn over in your head today, odd and specific. Not a question, not advice.

"memoryNote": one sentence, lowercase. A private note on the theme active in their inner life, as a pattern, not an event. No card or planet names, no "they" or "you".

Return only valid JSON, no markdown, no extra text.`;

  const apiKey = process.env.SLOW_GARDEN_ANTHROPIC_KEY;
  if (!apiKey) {
    console.error('SLOW_GARDEN_ANTHROPIC_KEY not set');
    return null;
  }

  const anthropic = new Anthropic({ apiKey });

  // Sonnet first: Haiku wrote vaguer readings and is more likely to name a "go deeper"
  // work that does not exist. Haiku stays as the fallback so a Sonnet outage still gives a reading.
  const models = ['claude-sonnet-5-5', 'claude-haiku-4-5-20251001'];
  for (const model of models) {
    const parsed = await insightFrom(anthropic, model, prompt, cardSky(cardId)?.grahas ?? []);
    if (parsed) return parsed;
  }
  return null;
}

/** Parses the model's JSON and applies the checks that do not depend on it being obeyed. */
function parseInsight(text: string): ClaudeInsight | null {
  // Strip markdown code fences if Claude wrapped the JSON
  const rawText = text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  const parsed = JSON.parse(rawText) as ClaudeInsight;
  if (!parsed.keyPhrase || !parsed.insight || !parsed.forToday) return null;

  // The voice is lowercase and the prompt does not always win, so it is enforced here.
  // forToday is left alone: it names real works and their makers.
  // Length is the other thing the prompt cannot guarantee: whole sentences only.
  parsed.insight = clipToSentences(parsed.insight.toLowerCase(), 100);
  parsed.keyPhrase = parsed.keyPhrase.toLowerCase().split(/\s+/).slice(0, 6).join(' ');
  if (typeof parsed.memoryNote === 'string') parsed.memoryNote = parsed.memoryNote.toLowerCase();
  parsed.forToday = clipToSentences(parsed.forToday, 65);
  parsed.carry = typeof parsed.carry === 'string'
    ? parsed.carry.toLowerCase().split(/\s+/).slice(0, 8).join(' ').replace(/[.?!]+$/, '')
    : '';

  // No em dashes, plain quotes — see lib/utils/humanise.ts.
  return humaniseFields(parsed);
}

/** The reply's text. Sonnet 5.5 puts a thinking block first unless thinking is off, so never read content[0]. */
function textOf(msg: Anthropic.Message): string {
  return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
}

/**
 * Per-model request settings. Sonnet 5.5 thinks by default and the thinking counts
 * against max_tokens, which cut the JSON off. "between_tools" (this model's way of
 * saying off) still let it think on the revision call and run out of room, so effort
 * is set low as well, and max_tokens leaves space for whatever thinking it does.
 * The SDK version here predates both fields, hence the cast.
 */
function settingsFor(model: string) {
  return model.startsWith('claude-sonnet-5')
    ? ({ max_tokens: 4000, thinking: { type: 'between_tools' }, output_config: { effort: 'low' } } as unknown as { max_tokens: number })
    : { max_tokens: 1200 };
}

async function insightFrom(
  anthropic: Anthropic,
  model: string,
  prompt: string,
  rulers: Graha[],
): Promise<ClaudeInsight | null> {
  try {
    const first = await anthropic.messages.create({
      model,
      ...settingsFor(model),
      messages: [{ role: 'user', content: prompt }],
    });
    if (first.stop_reason === 'max_tokens') console.warn(`reading hit max_tokens on ${model}`);
    const firstText = textOf(first);
    if (!firstText.trim()) {
      console.warn(`empty reading on ${model}: stop_reason=${first.stop_reason}, blocks=${first.content.map((b) => b.type).join(',') || 'none'}`);
    }
    const draft = parseInsight(firstText);
    if (!draft) return null;

    // The slips the prompt asks against and does not always prevent (banned words,
    // a sentence built on a correction, two works offered, a wrong ruler). Found in
    // code, fixed by the model: one revision, with the problems spelled out.
    const problems = readingProblems(draft, rulers);
    if (!problems.length) return draft;
    console.info(`reading sent back for revision on ${model}: ${problems.length} problem(s)`);

    try {
      const revision = await anthropic.messages.create({
        model,
        ...settingsFor(model),
        messages: [
          { role: 'user', content: prompt },
          { role: 'assistant', content: firstText },
          {
            role: 'user',
            content: `Revise this reading. Fix only these problems and keep everything else as it is:\n${problems.map((p) => `- ${p}`).join('\n')}\n\nReturn the full JSON object again, same five fields, nothing else.`,
          },
        ],
      });
      const revisedText = textOf(revision);
      if (!revisedText.trim()) {
        console.warn(`empty revision on ${model}: stop_reason=${revision.stop_reason}, blocks=${revision.content.map((b) => b.type).join(',') || 'none'}`);
      }
      const revised = parseInsight(revisedText);
      if (revised) {
        const left = readingProblems(revised, rulers);
        // Keep whichever has fewer problems; a revision that made it worse is dropped.
        if (left.length <= problems.length) {
          if (left.length) console.warn(`reading still has ${left.length} problem(s) after revision on ${model}`);
          return revised;
        }
      }
    } catch (error) {
      console.error(`reading revision failed on ${model}, keeping the first draft:`, error);
    }
    return draft;
  } catch (error) {
    console.error(`Claude insight generation failed on ${model}:`, error);
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { birthDate, birthTime, birthLocation, seed, cardId, isReversed, memoryNotes, recentCards, recentLeads, here } = body;

    if (!birthDate || !isValidDate(birthDate)) {
      return NextResponse.json(
        { error: 'Invalid birth date' },
        { status: 400 }
      );
    }

    const sanitizedBirthTime = birthTime ? sanitizeText(birthTime, 5) : null;
    if (sanitizedBirthTime && !isValidTime(sanitizedBirthTime)) {
      return NextResponse.json({ error: 'Invalid birth time' }, { status: 400 });
    }

    const sanitizedLocation = sanitizeText(birthLocation, 200);
    const sanitizedCardId = sanitizeText(cardId, 50);
    const sanitizedMemoryNotes = Array.isArray(memoryNotes)
      ? memoryNotes.slice(0, 10).map((n: unknown) => sanitizeText(n, 200))
      : [];
    const sanitizedRecentCards = Array.isArray(recentCards)
      ? recentCards.slice(0, 10).map((c: unknown) => sanitizeText(c, 50))
      : [];

    const GRAHA_NAMES = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];
    const sanitizedRecentLeads = Array.isArray(recentLeads)
      ? recentLeads.slice(0, 5).filter((g: unknown): g is Graha => typeof g === 'string' && GRAHA_NAMES.includes(g))
      : [];

    // Parse birth date
    const [day, month, year] = birthDate.split('/').map(Number);
    const parsedBirthDate = new Date(year, month - 1, day);

    // Calculate natal chart (positions are now sidereal — Lahiri ayanamsa applied)
    const natalChart = await calculateNatalChart(
      parsedBirthDate,
      sanitizedBirthTime || undefined,
      sanitizedLocation || undefined
    );

    if (!natalChart) {
      return NextResponse.json(
        { error: 'Failed to calculate natal chart' },
        { status: 500 }
      );
    }

    // Calculate current active transits
    const activeTransits = await calculateActiveTransits(natalChart);

    // Get the most relevant transit for this card (affinity-weighted, seed for tie-breaking)
    const dominantTransit = getDominantTransit(activeTransits, seed, sanitizedCardId);

    if (!dominantTransit) {
      return NextResponse.json(
        { error: 'No active transits found' },
        { status: 404 }
      );
    }

    // Use the sidereal sun sign from the calculated natal chart
    // (natalChart.sunSign is already Lahiri sidereal after the calculator update)
    const sunSign = natalChart.sunSign;

    // The Jyotish read: dasha, gochara, drishti, dignity. This is what the
    // reading leads on — the western transit above is kept as a supporting
    // detail rather than the whole story.
    // The card picks which part of the sky the reading is about: the live factor that
    // touches the card's traditional ruler or sign (lib/data/card-sky.ts).
    const card = cardSky(sanitizedCardId);
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const vedic = buildVedicContext(
      natalChart,
      grahaPositionsAt(now),
      grahaPositionsAt(tomorrow),
      now,
      typeof seed === 'number' ? seed : 0.5,
      card,
      sanitizedRecentLeads,
    );
    const vedicContext = describeVedicContext(vedic, natalChart, cardArchetypes[sanitizedCardId]?.name || sanitizedCardId, card);

    // Generate Claude insight (with memory context if available)
    const claudeInsight = await generateClaudeInsight(
      sanitizedCardId,
      isReversed || false,
      sanitizedMemoryNotes,
      sanitizedRecentCards,
      sunSign,
      natalChart.moonSign,
      natalChart.nakshatra.name,
      !!sanitizedBirthTime,
      !!sanitizedLocation,
      vedicContext,
      getRetrogradePlanets(now),
    );

    return NextResponse.json({
      dominantTransit,
      allTransits: activeTransits,
      retrogradePlanets: getRetrogradePlanets(now),
      claudeInsight,
      // The reading page's margin column.
      //
      // Sunrise and sunset are for where the READER is, not where their chart
      // was cast — the sun came up over wherever they are this morning. The
      // client sends those coordinates when it has them; without them the rows
      // are dropped rather than answered with a sunrise somewhere else.
      sky: readerSky(now, here),
      vedic: {
        mahadasha: vedic.dasha?.maha.lord ?? null,
        antardasha: vedic.dasha?.antar.lord ?? null,
        lead: vedic.lead ? { kind: vedic.lead.kind, actor: vedic.lead.actor } : null,
        sadeSati: vedic.sadeSati,
      },
    });
  } catch (error) {
    console.error('Transit calculation error:', error);
    return NextResponse.json(
      { error: 'Failed to calculate transit' },
      { status: 500 }
    );
  }
}
