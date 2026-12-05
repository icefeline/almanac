/**
 * The almanac's sounds, made on the spot with the Web Audio API: nothing is downloaded.
 *
 *   tick('down' | 'up')  a dry key-down click and a lighter release, for anything that can be pressed
 *   errorChord()         a short bright chord when an error box opens, in the spirit of the old desktops' alert
 *
 * One audio engine is shared by every sound on the page (the click ticks, the paper tear), so unlocking it once
 * unlocks them all.
 *
 * Phones, iPhones especially, keep page audio locked until a real gesture: a finger lifting (touchend, pointerup),
 * a click or a key. A finger going down is not enough, which is why the clicks used to stay silent there. So the
 * engine is resumed, and a single silent sample played through it, on each of those until it is running; the iPhone
 * also suspends it again when the app goes to the background, and the next tap brings it back.
 *
 * The almanac's own sounds can be turned off in the settings window (`soundOn` in lib/utils/settings.ts). That setting
 * is the almanac's only: the about page's desktop keeps its clicks, and its music player is never affected.
 */

import { soundOn } from './settings';

let ac: AudioContext | null = null;

/** The shared engine, created on first use and resumed if it was suspended. Null where there is no Web Audio. */
export function audio(): AudioContext | null {
  try {
    if (!ac) {
      const A = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!A) return null;
      ac = new A();
    }
    if (ac.state !== 'running') void ac.resume().catch(() => {});
    return ac;
  } catch {
    return null;
  }
}

/** Resume the engine inside a gesture, and push one silent sample through it, which is what unlocks it on iOS. */
function unlock() {
  const c = audio();
  if (!c) return;
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch {
    /* nothing to unlock with */
  }
}

let listening = false;
/** Listen, once per page, for the gestures a phone will unlock audio on. Cheap after the engine is running. */
export function installUnlock() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  const onGesture = () => {
    if (!ac || ac.state !== 'running') unlock();
  };
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(ev, onGesture, { capture: true, passive: true });
  }
}

/**
 * A click: a few milliseconds of band-passed noise and a falling square blip; higher and softer on release. `always`
 * is for the about page's desktop, whose clicks are its own and not the almanac's sound setting to turn off.
 */
export function tick(kind: 'down' | 'up', always = false) {
  if (!always && !soundOn()) return;
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const down = kind === 'down';

  const len = Math.floor(c.sampleRate * 0.03);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const noise = c.createBufferSource();
  noise.buffer = buf;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = down ? 2200 : 3200;
  band.Q.value = 1.2;
  const noiseGain = c.createGain();
  noiseGain.gain.value = down ? 0.45 : 0.22;
  noise.connect(band).connect(noiseGain).connect(c.destination);

  const osc = c.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(down ? 900 : 1400, t);
  osc.frequency.exponentialRampToValueAtTime(down ? 380 : 900, t + 0.04);
  const oscGain = c.createGain();
  oscGain.gain.setValueAtTime(down ? 0.05 : 0.025, t);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  osc.connect(oscGain).connect(c.destination);

  noise.start(t);
  osc.start(t);
  osc.stop(t + 0.06);
}

/**
 * The error box's sound: a major chord struck quickly from the bottom up, bright at first and ringing away over half
 * a second, a little like the alert an old desktop made. Made here, not a recording.
 */
export function errorChord() {
  if (!soundOn()) return;
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  const out = c.createGain();
  out.gain.value = 0.9;
  const tone = c.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5200;
  out.connect(tone).connect(c.destination);
  // C5 E5 G5 C6, each a hair after the last, the top one held longest
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, k) => {
    const t = t0 + k * 0.028;
    const ring = 0.45 + k * 0.08;
    for (const [type, mult, level] of [
      ['triangle', 1, 0.09],
      ['sine', 2, 0.03],
    ] as [OscillatorType, number, number][]) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + ring + 0.02);
    }
  });
}

/**
 * Let page audio play like a music app's: through the iPhone's silent switch, as a song should. Used by the music
 * player when a song starts. Safari 16.4+ only; elsewhere it does nothing.
 */
export function playbackSession() {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (s) s.type = 'playback';
  } catch {
    /* not supported */
  }
}
