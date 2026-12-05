'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TarotCard as TarotCardType } from '@/lib/types/tarot';
import type { Sky } from '@/lib/data/skies';
import { glyph } from './about/pixels';
import './about/about-desktop.css';
import './retro-window.css';

/* the about page's title-bar buttons, so a card window and an about window wear the same bar */
const GLYPHS = {
  close: glyph(['XX....XX', '.XX..XX.', '..XXXX..', '...XX...', '..XXXX..', '.XX..XX.', 'XX....XX']),
  max: glyph(['XXXXXXXXX', 'XXXXXXXXX', 'X.......X', 'X.......X', 'X.......X', 'X.......X', 'X.......X', 'X.......X', 'XXXXXXXXX']),
  restore: glyph(['..XXXXXX', '..XXXXXX', '..X....X', 'XXXXXX.X', 'XXXXXX.X', 'X....X.X', 'X....XXX', 'X....X..', 'XXXXXX..']),
};

export interface WindowRect { x: number; y: number; w: number; h: number }

interface CardWindowProps {
  date: string;
  card: TarotCardType;
  isReversed: boolean;
  /** Where the window starts, already anchored and clamped by the opener. */
  rect: WindowRect;
  z: number;
  /** The front-most window: its bar is navy, the others greyed, as on the about page. */
  active?: boolean;
  /**
   * The sky this card was drawn under. Decided by the opener from the day's
   * own draw stamp, so it is the same sky every time this card is opened.
   */
  sky: Sky;
  onFocus: () => void;
  onClose: () => void;
}

/** Default width: wide enough for the reading's own layout, which adapts to whatever the window becomes. */
export const WIN_W = 420;
const MIN_W = 360;
const MIN_H = 320;
/**
 * Just under the 880px the reading uses to switch to its two-column desktop
 * layout. The window holds the mobile reading, so it is never allowed to get
 * wide enough to turn into a different page under the reader's hands mid-drag.
 */
const MAX_W = 1100;
/** How much room the window leaves the nav at the top of the screen. */
const GAP = 12;

function navH() {
  if (typeof window === 'undefined') return 80;
  const v = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--nav-h'),
  );
  return Number.isFinite(v) && v > 0 ? v : 80;
}

/**
 * Keep a window whole and on screen.
 *
 * The usual desktop rule is "leave the titlebar reachable" and let the rest
 * hang off the edge. That is right for a file manager and wrong here: this
 * window is a reading surface, there is no second monitor to spill onto, and a
 * window half off the bottom is not a window the reader chose to put there —
 * it is a broken layout. So the whole thing stays inside, and the height gives
 * way before the position does.
 */
export function clampRect(r: WindowRect): WindowRect {
  if (typeof window === 'undefined') return r;
  const top = navH() + GAP;
  const bottom = window.innerHeight - GAP;
  const w = Math.max(MIN_W, Math.min(r.w, MAX_W, window.innerWidth - GAP * 2));
  const h = Math.max(MIN_H, Math.min(r.h, bottom - top));
  return {
    w, h,
    x: Math.max(GAP, Math.min(r.x, window.innerWidth - w - GAP)),
    y: Math.max(top, Math.min(r.y, bottom - h)),
  };
}

/**
 * Where a window should open for the day that was clicked.
 *
 * Beside the cell, on whichever side has room, near the height it was clicked
 * at — so the reading comes out of the day rather than appearing somewhere
 * unrelated. `index` only cascades windows that have no cell to come from.
 */
export function rectForCell(cell: DOMRect | null, index: number): WindowRect {
  const top = navH() + GAP;
  const h = typeof window === 'undefined'
    ? 560
    : Math.min(880, window.innerHeight - top - GAP);

  if (!cell) {
    const k = index % 6;
    return clampRect({ x: 240 + k * 34, y: top + k * 30, w: WIN_W, h });
  }
  const roomRight = typeof window !== 'undefined'
    && cell.right + 16 + WIN_W <= window.innerWidth - GAP;
  return clampRect({
    x: roomRight ? cell.right + 16 : cell.left - 16 - WIN_W,
    // A little above the cell, so the day itself stays visible beside its window.
    y: cell.top - 40,
    w: WIN_W,
    h,
  });
}

export default function CardWindow({
  date, card, isReversed, rect, z, active = true, onFocus, onClose,
}: CardWindowProps) {
  /**
   * Where the window is, and — while it is zoomed — where it came from, so the
   * zoom button is a toggle rather than a one-way trip.
   *
   * `restore` is part of the state rather than a ref beside it, because the
   * only place it changes is inside a `setState` updater, and an updater must
   * be a pure function of the previous state. Writing a ref from in there is a
   * side effect React is free to run twice, which it does in development —
   * zoom then un-zoomed itself on every click and the button looked dead.
   */
  const [r, setR] = useState<WindowRect & { restore: WindowRect | null }>(
    { ...rect, restore: null },
  );
  const [dragging, setDragging] = useState(false);
  const drag = useRef<
    { mode: 'move' | 'resize'; px: number; py: number; from: WindowRect } | null
  >(null);

  const fileName = `${date.slice(5).replace('-', '-')}.TXT`;

  const begin = (mode: 'move' | 'resize') => (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onFocus();
    drag.current = { mode, px: e.clientX, py: e.clientY, from: r };
    setDragging(true);
  };

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.px, dy = e.clientY - d.py;
      const next = clampRect(
        d.mode === 'move'
          ? { ...d.from, x: d.from.x + dx, y: d.from.y + dy }
          : { ...d.from, w: d.from.w + dx, h: d.from.h + dy },
      );
      // Moving or resizing a zoomed window is the reader choosing a size, so
      // there is nothing left to restore — the zoom button starts over.
      setR({ ...next, restore: null });
    };
    const up = () => { drag.current = null; setDragging(false); };
    const resize = () => setR(prev => ({ ...clampRect(prev), restore: prev.restore }));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const zoom = useCallback(() => {
    onFocus();
    setR(prev => {
      if (prev.restore) return { ...clampRect(prev.restore), restore: null };
      const top = navH() + GAP;
      /*
        Taller, not wider. The reading inside is the mobile one, and it stays
        the mobile one at every size — widening the window past 880 would trip
        the reading's own layout over to the two-column desktop version, which
        is a different page, not a bigger one. What a reader wants from this
        button is more of the reading at once, and that is height.
      */
      const big = clampRect({
        x: prev.x,
        y: top,
        w: prev.w,
        h: window.innerHeight - top - GAP,
      });
      return { ...big, restore: { x: prev.x, y: prev.y, w: prev.w, h: prev.h } };
    });
  }, [onFocus]);

  return (
    <div
      role="dialog"
      aria-label={`Card reading for ${new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
      onMouseDown={onFocus}
      className="sg-win hidden md:flex fixed flex-col overflow-hidden"
      style={{
        left: r.x, top: r.y, width: r.w, height: r.h, zIndex: z,
        /* the live sky is the ground; the window is a sheet of paper laid on it, in the app's own ink and paper
           (they swap at night with everything else), framed in black like the retro buttons */
        background: 'var(--w-veil)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        border: '2px solid #000',
        boxShadow: '5px 6px 0 rgba(9,14,7,.5)',
        '--sky-ink': 'var(--w-ink)',
        '--sky-body': 'var(--w-body)',
      } as React.CSSProperties}
    >
      {/* the about page's title bar: navy, the file's icon and name, maximise and close on the right */}
      <div className="wd-chrome wd-wrap flex-none" data-active={active ? '' : undefined} style={{ borderBottom: '2px solid #000' }}>
        <div className="wd-titlebar" onMouseDown={begin('move')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/about/icons/tarot-16.png" alt="" width={16} height={16} />
          <span className="wd-ttl">{fileName.toLowerCase()}</span>
          <span className="wd-tbtns">
            <button
              type="button"
              className="wd-tbtn"
              aria-label={r.restore ? `Restore ${fileName}` : `Maximise ${fileName}`}
              style={{ '--g': r.restore ? GLYPHS.restore : GLYPHS.max, '--gp': '3px 2px', '--gpa': '4px 3px' } as React.CSSProperties}
              onMouseDown={e => e.stopPropagation()}
              onClick={zoom}
            />
            <button
              type="button"
              className="wd-tbtn is-close"
              aria-label={`Close ${fileName}`}
              style={{ '--g': GLYPHS.close, '--gp': '4px 3px', '--gpa': '5px 4px' } as React.CSSProperties}
              onMouseDown={e => e.stopPropagation()}
              onClick={onClose}
            />
          </span>
        </div>
      </div>

      {/*
        `overscroll-contain` is the load-bearing class here. The year view keeps
        scrolling behind an open window — that is the point of a window rather
        than the sheet, which locks the body — so without it, reaching the
        bottom of a reading would carry on and scroll the year out from under
        the window the reader is still reading.

        Transparent, so the frame's sky shows through the reading.
      */}
      <div className="flex-1 min-h-0">
        {/* the reading in a frame of its own: its layout is built against the size of its screen, and here the screen is the window */}
        <iframe
          title={`Reading for ${date}`}
          src={`/reading/${date}`}
          className="block w-full h-full"
          style={{ border: 0, background: 'transparent', pointerEvents: dragging ? 'none' : 'auto' }}
        />
      </div>

      <div
        onMouseDown={begin('resize')}
        role="separator"
        aria-label="Resize"
        className="absolute right-0 bottom-0 w-[18px] h-[18px] cursor-nwse-resize"
        style={{
          borderLeft: '2px solid #000',
          borderTop: '2px solid #000',
          background: 'repeating-linear-gradient(135deg, #000 0 1px, transparent 1px 4px)',
        }}
      />
    </div>
  );
}
