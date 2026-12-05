'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { glyph } from './about/pixels';
import './about/about-desktop.css';
import './retro-window.css';

/*
 * One window from the about page's desktop, opened over any other page: the same grey frame, the navy title bar you
 * drag it by, and the close box. The look is the about page's own stylesheet; this only adds a see-through layer to
 * float it on (retro-window.css), so a dialog on the card page and a window on the about page are the same object.
 *
 * It opens in the middle of the screen, closes on Escape or the close box, and takes the focus while it is open.
 */

const CLOSE = glyph(['XX....XX', '.XX..XX.', '..XXXX..', '...XX...', '..XXXX..', '.XX..XX.', 'XX....XX']);

export default function RetroWindow({
  title,
  icon,
  width = 300,
  active = true,
  onClose,
  children,
}: {
  title: string;
  /** one of the about page's 16px icons, by name (public/about/icons) */
  icon?: string;
  /** in the window's own pixels, before the desktop's scale */
  width?: number;
  /** false while another window (an error box) sits over this one: its title bar goes grey */
  active?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // centred once its size is known
  useLayoutEffect(() => {
    const box = win.current?.getBoundingClientRect();
    if (!box) return;
    setPos({
      x: Math.max(8, Math.round((window.innerWidth - box.width) / 2)),
      y: Math.max(8, Math.round((window.innerHeight - box.height) / 2.4)),
    });
  }, []);

  useEffect(() => {
    // Escape closes only the window in front: one under an error box leaves it to the box
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && active && onClose();
    window.addEventListener('keydown', onKey);
    if (active) win.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, active]);

  const clamp = (x: number, y: number) => {
    const box = win.current?.getBoundingClientRect();
    const w = box?.width ?? 300;
    // at least a strip of the title bar stays on the screen, so it can always be dragged back
    return {
      x: Math.min(window.innerWidth - 60, Math.max(60 - w, x)),
      y: Math.min(window.innerHeight - 30, Math.max(0, y)),
    };
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="wd-root wd-layer">
      <div
        ref={wrap}
        className="wd-wrap"
        data-active={active ? '' : undefined}
        style={{ '--x': `${pos?.x ?? -9999}px`, '--y': `${pos?.y ?? 0}px`, visibility: pos ? 'visible' : 'hidden' } as CSSProperties}
      >
        <div ref={win} role="dialog" aria-label={title} tabIndex={-1} className="wd-win" style={{ '--w': `${width}px` } as CSSProperties}>
          <div
            className="wd-titlebar"
            onPointerDown={(e) => {
              if ((e.target as Element).closest('.wd-tbtns') || !pos) return;
              drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) setPos(clamp(d.ox + e.clientX - d.sx, d.oy + e.clientY - d.sy));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {icon && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/about/icons/${icon}-16.png`} alt="" width={16} height={16} />
            )}
            <span className="wd-ttl">{title}</span>
            <span className="wd-tbtns">
              <button
                type="button"
                className="wd-tbtn is-close"
                aria-label={`close ${title}`}
                style={{ '--g': CLOSE, '--gp': '4px 3px', '--gpa': '5px 4px' } as CSSProperties}
                onClick={onClose}
              />
            </span>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A labelled checkbox row, label on the left and the box on the right, as in an old settings panel. */
export function RetroCheck({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="wd-row" data-disabled={disabled ? '' : undefined}>
      <span className="wd-row-txt">
        <span className="wd-row-lbl">{label}</span>
        {hint && <span className="wd-row-hint">{hint}</span>}
      </span>
      <input type="checkbox" className="wd-cb" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
