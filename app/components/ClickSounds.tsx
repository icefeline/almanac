'use client';

import { useEffect } from 'react';
import { installUnlock, tick } from '@/lib/utils/sound';
import { soundOn } from '@/lib/utils/settings';

/**
 * Click sounds for the retro buttons: a dry key-down tick when a button is pressed and a lighter tick when it is let
 * go, like a keyboard switch. The sounds themselves, and the unlocking a phone needs before it will play anything,
 * live in lib/utils/sound.ts; this only listens, once on the whole page, for anything that can be pressed (buttons,
 * links, role=button, selects, summaries) unless it is disabled. The settings window turns off the almanac's clicks; the about page's desktop keeps its own.
 */

const PRESSABLE = 'button, a[href], [role="button"], select, summary, label[for], .sg-retro, .wd-cb, .wd-row';

export default function ClickSounds() {
  useEffect(() => {
    installUnlock();
    let pressed: Element | null = null;

    const target = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.(PRESSABLE) ?? null;
      if (!el) return null;
      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
      return el;
    };

    // the about page's desktop (its windows sit in a .wd-root of their own; the almanac's floating windows are a
    // .wd-layer) keeps its clicks whatever the almanac's sound setting says
    const onAbout = (el: Element) => !!el.closest('.wd-root:not(.wd-layer)');

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = target(e);
      if (!el) return;
      const about = onAbout(el);
      if (!about && !soundOn()) return;
      pressed = el;
      tick('down', about);
    };
    const up = (e: PointerEvent) => {
      const el = pressed;
      pressed = null;
      if (!el) return;
      const about = onAbout(el);
      if (!about && !soundOn()) return;
      // let go over the same thing it was pressed on
      if ((e.target as Element | null)?.closest?.(PRESSABLE) === el) tick('up', about);
    };
    const cancel = () => {
      pressed = null;
    };

    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', cancel, true);
    };
  }, []);

  return null;
}
