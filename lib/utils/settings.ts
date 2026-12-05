/**
 * The almanac's settings, as the settings window (app/components/Settings.tsx) changes them.
 *
 * Each is one localStorage key, the same keys onboarding already writes, so a choice made there shows up here and
 * the other way round. Changing one fires `sg:settings` on the window, so anything already on screen (the card
 * page's reading) can follow without a reload.
 */

import { clearHere, getHere, hasHere } from './here';

const AI_KEY = 'slow-garden-personalise';
const REVERSED_KEY = 'slow-garden-reversals';
const LOCATION_KEY = 'slow-garden-use-location';
const SOUND_KEY = 'slow-garden-sound';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage refused (private mode, full): the setting holds for this visit only
  }
  window.dispatchEvent(new Event('sg:settings'));
};

/** The personal reading under each card. On unless turned off. */
export const aiReadingsOn = () => read(AI_KEY) !== 'false';
export const setAiReadings = (on: boolean) => write(AI_KEY, on ? 'true' : 'false');

/** Whether a draw can come up reversed. On unless turned off; only future draws are affected. */
export const reversalsOn = () => read(REVERSED_KEY) !== 'false';
export const setReversals = (on: boolean) => write(REVERSED_KEY, on ? 'true' : 'false');

/** The click sounds and the error chord (lib/utils/sound.ts). On unless turned off; the key predates this window. */
export const soundOn = () => read(SOUND_KEY) !== 'off';
export const setSound = (on: boolean) => write(SOUND_KEY, on ? 'on' : 'off');

/** Whether the reader's own sky (sunrise, sunset) is used. */
export const locationOn = () => read(LOCATION_KEY) === 'true' || hasHere();

/**
 * Turn location on or off. Turning it on asks the browser, and resolves false when the browser will not hand
 * over a position (refused, or no location on this device), in which case the setting stays off.
 */
export async function setLocation(on: boolean): Promise<boolean> {
  if (!on) {
    clearHere();
    write(LOCATION_KEY, 'false');
    return true;
  }
  const granted = !!(await getHere({ ask: true }));
  write(LOCATION_KEY, granted ? 'true' : 'false');
  return granted;
}
