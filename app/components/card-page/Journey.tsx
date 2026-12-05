'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './card-page.module.css';

/**
 * The reading as one horizontal journey.
 *
 * Every category of the reading is a scene, each taking most of the screen, laid
 * end to end so the edge of the next is always showing. You move through them the
 * way you'd expect with nothing on screen to operate:
 *
 *   - a trackpad swipe or touch drag works natively
 *   - the mouse wheel glides it sideways continuously, and hands the wheel back to
 *     the page at either end
 *   - a mouse can click and drag it
 *
 * Nothing else is on screen but the scenes. Only laid out sideways on
 * the page surface (`.sheet`); a year-view window keeps the plain vertical stack,
 * where the scenes are just blocks.
 */
/** A square-ended arrow, pointing right and turned by `turn` degrees. */
function CueArrow({ turn }: { turn: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ transform: `rotate(${turn}deg)` }}>
      <path d="M3 12h17M13 5l7 7-7 7" stroke="currentColor" strokeWidth="3.4" strokeLinecap="square" />
    </svg>
  );
}

export function Journey({ children, cue = true }: { children: ReactNode; /** Show the arrows that say which way there is more. Off while the leaf still covers the page. */ cue?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ right: false, down: false });
  const seenRight = useRef(false);
  // once the reader has moved to another scene themselves, the right tab has done its job and does not come back (on this device)
  const markSeen = useCallback(() => {
    if (seenRight.current) return;
    seenRight.current = true;
    try { localStorage.setItem('sg-cue-seen-right', '1'); } catch { /* the tab just stays gone for this visit */ }
  }, []);
  useEffect(() => {
    try { seenRight.current = localStorage.getItem('sg-cue-seen-right') === '1'; } catch { /* first-time behaviour */ }
  }, []);

  // Which tab to show, one at a time, as the reader moves:
  //   - at rest on a scene that goes on below: the down tab; it goes as soon as they start scrolling down
  //   - at the foot of such a scene, or at rest on one that fits: the right tab; it goes as soon as they start moving right
  //     (or back up the scene)
  // Nothing shows while the strip is between two scenes.
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const scenes = Array.from(el.querySelectorAll<HTMLElement>(`.${styles.scene}`));
    if (!scenes.length) return;
    const at = scenes.reduce((best, sc) => (Math.abs(sc.offsetLeft - el.scrollLeft) < Math.abs(best.offsetLeft - el.scrollLeft) ? sc : best), scenes[0]);
    const atRest = Math.abs(at.offsetLeft - el.scrollLeft) < 8;
    const next = el.scrollLeft < el.scrollWidth - el.clientWidth - 12;
    // only a scene that really scrolls (the distill field and others that merely overflow do not)
    const oy = getComputedStyle(at).overflowY;
    // the distill field is never a scrolling scene, however its boxes overflow
    const isField = !!at.querySelector('[class*="distillScene"]');
    const scrollable = !isField && (oy === 'auto' || oy === 'scroll') && at.scrollHeight > at.clientHeight + 12;
    const atTop = at.scrollTop < 8;
    const atBottom = at.scrollTop + at.clientHeight >= at.scrollHeight - 12;
    const down = atRest && scrollable && atTop;
    const right = !seenRight.current && atRest && next && (!scrollable || atBottom);
    setMore((m) => (m.right === right && m.down === down ? m : { right, down }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { capture: true, passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    const t = window.setInterval(measure, 1200); // fonts, images and the reading arriving change heights without an event
    return () => {
      el.removeEventListener('scroll', measure, true);
      ro.disconnect();
      mo.disconnect();
      clearInterval(t);
    };
  }, [measure]);
  const goRight = () => {
    const el = ref.current;
    if (!el) return;
    const lefts = Array.from(el.querySelectorAll<HTMLElement>(`.${styles.scene}`)).map((s) => s.offsetLeft);
    const next = lefts.find((l) => l > el.scrollLeft + 8);
    if (next !== undefined) {
      markSeen();
      el.scrollTo({ left: next, behavior: 'smooth' });
    }
  };
  const goDown = () => {
    const el = ref.current;
    if (!el) return;
    const scenes = Array.from(el.querySelectorAll<HTMLElement>(`.${styles.scene}`));
    const at = scenes.reduce((best, sc) => (Math.abs(sc.offsetLeft - el.scrollLeft) < Math.abs(best.offsetLeft - el.scrollLeft) ? sc : best), scenes[0]);
    at.scrollBy({ top: at.clientHeight * 0.8, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // The wheel glides the whole strip sideways, continuously: each tick pushes a target and the
    // strip eases toward it, so it carries on a moment after you stop, like a trackpad. Nothing
    // snaps to a scene. At either end the wheel goes back to the page.
    let target = el.scrollLeft;
    let raf = 0;
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const max = () => el.scrollWidth - el.clientWidth;
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const glide = () => {
      const before = el.scrollLeft;
      const d = target - before;
      if (Math.abs(d) < 0.75) {
        stop();
        return;
      }
      el.scrollLeft = before + d * 0.14;
      // the end of the strip (or anything else) stopped it: let go rather than push forever
      if (Math.abs(el.scrollLeft - before) < 0.3) {
        stop();
        return;
      }
      raf = requestAnimationFrame(glide);
    };

    const onWheel = (e: WheelEvent) => {
      // a real sideways gesture (trackpad) already does the right thing
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        stop();
        return;
      }
      if (!raf) target = el.scrollLeft;
      const direction = e.deltaY > 0 ? 1 : -1;
      if (direction > 0) markSeen();
      if ((direction < 0 && target <= 1) || (direction > 0 && target >= max() - 1)) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1;
      target = Math.max(0, Math.min(max(), target + e.deltaY * unit * 1.1));
      if (reduced()) {
        el.scrollLeft = target;
        return;
      }
      if (!raf) raf = requestAnimationFrame(glide);
    };

    // The card scene fits the screen: if its contents run past the bottom it is scaled down just enough to sit inside it.
    // Every other scene is as tall as its words and scrolls up and down inside itself.
    let fitRaf = 0;
    const fitAll = () => {
      fitRaf = 0;
      el.querySelectorAll<HTMLElement>(`.${styles.sceneHero}`).forEach((scene) => {
        const stack = scene.querySelector<HTMLElement>(`:scope > .${styles.sceneStack}`);
        if (!stack) return;
        stack.style.zoom = '';
        stack.style.width = '';
        stack.style.height = '';
        if (stack.scrollHeight <= stack.clientHeight + 1) return;
        for (let z = 0.96; z > 0.4; z -= 0.04) {
          stack.style.zoom = String(z);
          stack.style.width = `${100 / z}%`;
          stack.style.height = `${100 / z}%`;
          if (stack.scrollHeight <= stack.clientHeight + 1) break;
        }
      });
      // On a wide screen nothing scrolls up and down (the mouse wheel moves the strip sideways), so a scene whose words are taller than the
      // screen, a long reading and its try-this, is set a little smaller until it fits. Phones scroll within the scene instead.
      const wide = window.innerWidth > 760;
      // (a transform, not zoom: zoom's treatment of widths differs between browsers, and a stack wider than its scene is cut off at the scene's edge)
      el.querySelectorAll<HTMLElement>(`.${styles.scene}:not(.${styles.sceneHero})`).forEach((scene) => {
        const stack = scene.querySelector<HTMLElement>(`:scope > .${styles.sceneStack}`);
        if (!stack) return;
        stack.style.transform = '';
        stack.style.transformOrigin = '';
        stack.style.width = '';
        // it fits when nothing scrolls and the stack ends inside the scene's own bottom padding (words may not run into the margin either)
        // (scenes that only overflow on show, like the distill field, are left alone: only a scene that scrolls is fitted)
        const oy = getComputedStyle(scene).overflowY;
        if (oy !== 'auto' && oy !== 'scroll') return;
        const padB = parseFloat(getComputedStyle(scene).paddingBottom) || 0;
        const contentBottom = () => {
          let b = 0;
          stack.querySelectorAll<HTMLElement>('*').forEach((n) => {
            if (n.children.length || !n.textContent?.trim() || n.closest('svg')) return;
            b = Math.max(b, n.getBoundingClientRect().bottom);
          });
          return b;
        };
        const fits = () => scene.scrollHeight <= scene.clientHeight + 1 && contentBottom() <= scene.getBoundingClientRect().bottom - padB + 1;
        if (!wide || fits()) return;
        stack.style.transformOrigin = 'top left';
        for (let z = 0.96; z > 0.5; z -= 0.04) {
          stack.style.transform = `scale(${z})`;
          stack.style.width = `${100 / z}%`;
          if (fits()) break;
        }
      });
      evenGaps();
    };
    // On a wide screen the scenes are spaced by what can be seen, not by their boxes. Every scene is the same width, but
    // the card and the short scenes fill only the middle of theirs, so the space between one scene's last word and the
    // next scene's first was 90px in one place and 400px in another. Each scene after the first is pulled in or pushed
    // out until the gap from the visible edge of the one before is the same everywhere.
    const evenGaps = () => {
      const scenes = Array.from(el.querySelectorAll<HTMLElement>(`.${styles.track} > .${styles.scene}`));
      scenes.forEach((sc) => (sc.style.marginLeft = ''));
      if (scenes.length < 2) return;
      // The card has the first screen to itself: the scene after it starts exactly at the screen's right edge, so after
      // the calendar is torn away nothing of "for you" shows until the reader moves on. (Its width is set in several
      // places in the stylesheet, one per screen size, and none of them is a whole screen, so it is squared up here.)
      const heroFirst = scenes[0].classList.contains(styles.sceneHero);
      if (heroFirst) {
        const heroRight = scenes[0].getBoundingClientRect().right - el.getBoundingClientRect().left + el.scrollLeft;
        scenes[1].style.marginLeft = `${Math.round(el.clientWidth - heroRight)}px`;
      }
      if (window.innerWidth <= 760) return;
      const ink = (sc: HTMLElement) => {
        const box = sc.getBoundingClientRect();
        let l = Infinity;
        let r = -Infinity;
        const take = (rect: DOMRect) => {
          if (!rect.width || !rect.height) return;
          l = Math.min(l, Math.max(rect.left, box.left));
          r = Math.max(r, Math.min(rect.right, box.right));
        };
        const walk = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT);
        let t: Node | null;
        while ((t = walk.nextNode())) {
          const host = t.parentElement;
          if (!t.textContent?.trim() || !host || host.closest('svg')) continue;
          // screen-reader text is clipped to a pixel but its range still spans the whole line, far off to the side
          const hb = host.getBoundingClientRect();
          if (hb.width <= 1 || hb.height <= 1) continue;
          const range = document.createRange();
          range.selectNodeContents(t);
          Array.from(range.getClientRects()).forEach(take);
        }
        // canvases are left out: the card name's is as wide as the scene whatever the name (its letters are measured from
        // the transparent text under it instead), and the distill field's tracking overlay hangs outside the scene on purpose
        sc.querySelectorAll<HTMLElement | SVGElement>('img, svg').forEach((n) => {
          if (n.parentElement?.closest('svg')) return;
          // the keyword ring is as wide as its words, not its square box (marked data-ink="words"); any other drawing,
          // like the distill field with its tracking lines, is as wide as it is drawn
          const words = n.getAttribute('data-ink') === 'words' ? n.querySelectorAll<SVGTextElement>('text') : [];
          if (words.length) words.forEach((w) => take(w.getBoundingClientRect()));
          else take(n.getBoundingClientRect());
        });
        return l === Infinity ? null : { left: l - box.left, right: box.right - r };
      };
      const gap = Math.max(96, window.innerWidth * 0.07);
      const edges = scenes.map(ink);
      for (let i = heroFirst ? 2 : 1; i < scenes.length; i++) {
        const before = edges[i - 1];
        const here = edges[i];
        if (!before || !here) continue;
        scenes[i].style.marginLeft = `${Math.round(gap - before.right - here.left)}px`;
      }
    };

    const queueFit = () => {
      if (!fitRaf) fitRaf = requestAnimationFrame(fitAll);
    };
    queueFit();
    const ro = new ResizeObserver(queueFit);
    ro.observe(el);
    // and every scene's contents, since some size their own text after they mount (the about scene fits its words to
    // the page), which neither the strip's own size nor a change to the text would report
    const watchContents = () =>
      el.querySelectorAll<HTMLElement>(`.${styles.sceneStack} > *`).forEach((n) => ro.observe(n));
    watchContents();
    // New words (the reading arriving) are fitted straight away, before the browser paints: waiting a frame showed
    // them once at full size, then shrunk and shifted, which read as a glitch.
    const mo = new MutationObserver(() => {
      watchContents();
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitAll();
    });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    document.fonts?.ready.then(queueFit).catch(() => {});
    window.addEventListener('resize', queueFit);

    let startX = 0;
    let startLeft = 0;
    let dragging = false;
    let moved = false;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      // leave the writing box, links and buttons alone
      if ((e.target as HTMLElement).closest('textarea, input, button, a, summary, select')) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startLeft = el.scrollLeft;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) {
        moved = true;
        el.classList.add(styles.dragging);
      }
      el.scrollLeft = startLeft - dx;
    };
    const onUp = () => {
      if (!dragging) return;
      if (moved && el.scrollLeft > startLeft + 8) markSeen();
      dragging = false;
      el.classList.remove(styles.dragging);
    };
    // a drag that moved is not a click
    const onClick = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };

    // On a touch screen one swipe moves exactly one scene. The strip follows the finger while it is down; when it lifts, a
    // flick or a drag of more than a thumb's width goes on to the next scene (or back to the last), and anything shorter
    // settles where it was. Vertical swipes are left to the scene, which scrolls up and down on its own.
    const touchScreen = window.matchMedia('(pointer: coarse)').matches;
    let tx = 0;
    let ty = 0;
    let tl = 0;
    let tt = 0;
    let axis: '' | 'x' | 'y' = '';
    let dxNow = 0;
    const sceneLefts = () => Array.from(el.querySelectorAll<HTMLElement>(`.${styles.scene}`)).map((s) => s.offsetLeft);
    const nearest = (lefts: number[], x: number) => lefts.reduce((best, l, i) => (Math.abs(l - x) < Math.abs(lefts[best] - x) ? i : best), 0);
    const onTouchStart = (e: TouchEvent) => {
      if (!touchScreen || e.touches.length !== 1) return;
      stop();
      tx = e.touches[0].clientX;
      ty = e.touches[0].clientY;
      tl = el.scrollLeft;
      tt = performance.now();
      axis = '';
      dxNow = 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!touchScreen || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - tx;
      const dy = e.touches[0].clientY - ty;
      if (!axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (axis !== 'x') return;
      dxNow = dx;
      el.classList.add(styles.swiping);
      el.scrollLeft = tl - dx;
    };
    const onTouchEnd = () => {
      if (!touchScreen || axis !== 'x') return;
      axis = '';
      const lefts = sceneLefts();
      const from = nearest(lefts, tl);
      const v = dxNow / Math.max(1, performance.now() - tt); // px per ms, negative = towards the next scene
      let to = from;
      if (dxNow < -40 || v < -0.35) to = from + 1;
      else if (dxNow > 40 || v > 0.35) to = from - 1;
      to = Math.max(0, Math.min(lefts.length - 1, to));
      el.classList.remove(styles.swiping);
      if (to > from) markSeen();
      el.scrollTo({ left: lefts[to], behavior: reduced() ? 'auto' : 'smooth' });
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    el.addEventListener('wheel', onWheel, { passive: false });
    // a finger or a click takes the strip back from the glide
    el.addEventListener('touchstart', stop, { passive: true });
    el.addEventListener('pointerdown', stop);
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(fitRaf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', queueFit);
      stop();
      el.removeEventListener('touchstart', stop);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('click', onClick, true);
    };
  }, []);

  return (
    <>
      <div ref={ref} className={styles.journey} tabIndex={0} role="region" aria-label="The reading. Scroll sideways.">
        <div className={styles.track}>{children}</div>
      </div>
      {/* two paper tabs in the lime of the pull tab on the leaf: one hangs off the foot of the screen when there is more of this
          scene below, one off the right edge when there is another scene beside it */}
      {cue && more.down && (
        <button type="button" className={styles.tabDown} onClick={goDown} aria-label="Scroll down">
          <span>scroll</span>
          <CueArrow turn={90} />
        </button>
      )}
      {cue && more.right && (
        <button type="button" className={styles.tabRight} onClick={goRight} aria-label="Next section">
          <CueArrow turn={0} />
        </button>
      )}
    </>
  );
}

/**
 * One scene of the journey: a small label at the top, the scene's one hero in the
 * middle. Every scene is built the same way, so they read as one thing. `hero` is the opening scene, the card.
 */
export function Scene({ children, hero = false, name, hint }: { children: ReactNode; hero?: boolean; name?: string; hint?: string }) {
  return (
    <section className={`${styles.scene} ${hero ? styles.sceneHero : ''}`}>
      {/* Every other scene pins its label to the top corner, outside the stack: the stack is scaled down to fit when
          its words run long (see fitAll above), and a label inside it shrank and slid down with it, so the headings
          no longer lined up from scene to scene. */}
      {!hero && name && <div className={styles.sceneLabel}>{name}</div>}
      {!hero && hint && <div className={styles.sceneHint}>{hint}</div>}
      {/* the card's label and the card are one centred group, so there is no dead space between them */}
      <div className={styles.sceneStack}>
        {hero && name && <div className={styles.sceneLabel}>{name}</div>}
        {hero && hint && <div className={styles.sceneHint}>{hint}</div>}
        {children}
      </div>
    </section>
  );
}
