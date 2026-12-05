'use client';

import { useEffect, useRef, useState } from 'react';
import RetroWindow, { RetroCheck } from './RetroWindow';
import {
  agoLabel,
  readState,
  requestPersistence,
  restoreBackup,
  parseBackup,
  saveBackup,
  type BackupFile,
  type SaveState,
} from '@/lib/utils/backup';
import { aiReadingsOn, locationOn, reversalsOn, setAiReadings, setLocation, setReversals } from '@/lib/utils/settings';

/*
 * The settings button with the view buttons, and the window it opens: an old settings panel, a label on the left and
 * a box on the right, in the about page's windows.
 *
 * It took over from the save button, so saving lives here too. Everything already saves itself into this browser on
 * every change; what it cannot do is survive the browser (clearing site data erases it, with no copy anywhere else).
 * So the window says when a copy was last made, makes one, and restores from one. A small dot on the button still
 * pulses at a checkpoint (the first week, then every thirty draws) to suggest a copy. Nothing here sends anything
 * anywhere; a copy is a file the reader keeps.
 */

const LIME = '#C9F24E';
const INK = '#172211';

type View = 'settings' | 'confirm' | 'done';

export default function Settings() {
  const [state, setState] = useState<SaveState>({ draws: 0, lastBackup: null, due: false });
  const [flash, setFlash] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('settings');

  const [ai, setAi] = useState(true);
  const [reversed, setReversed] = useState(true);
  const [here, setHere] = useState(false);
  const [hereBusy, setHereBusy] = useState(false);
  const [hereRefused, setHereRefused] = useState(false);

  const [pending, setPending] = useState<{ backup: BackupFile; draws: number } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setState(readState());
    requestPersistence(); // best effort; the browser may say no
    try {
      setCanShare(typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['x'], 'x.json', { type: 'application/json' })] }));
    } catch {
      setCanShare(false);
    }
    const refresh = () => setState(readState());
    window.addEventListener('slow-garden:backup', refresh);

    // Notice writes so the button can show a tick. The app writes to localStorage from many places; this watches the
    // one method rather than touching each of them, and puts it back on unmount.
    const proto = Storage.prototype;
    const original = proto.setItem;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let off: ReturnType<typeof setTimeout> | undefined;
    proto.setItem = function (this: Storage, key: string, value: string) {
      original.call(this, key, value);
      if (this !== window.localStorage || key.startsWith('slow-garden-backup-')) return;
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        setState(readState());
        setFlash(true);
        clearTimeout(off);
        off = setTimeout(() => setFlash(false), 1800);
      }, 350);
    };
    return () => {
      proto.setItem = original;
      window.removeEventListener('slow-garden:backup', refresh);
      clearTimeout(debounce);
      clearTimeout(off);
    };
  }, []);

  function openWindow() {
    setView('settings');
    setMessage('');
    setPending(null);
    setState(readState());
    setAi(aiReadingsOn());
    setReversed(reversalsOn());
    setHere(locationOn());
    setHereRefused(false);
    setOpen(true);
  }

  async function onLocation(on: boolean) {
    setHereBusy(true);
    setHereRefused(false);
    const ok = await setLocation(on);
    setHere(on && ok);
    setHereRefused(on && !ok);
    setHereBusy(false);
  }

  async function onSave() {
    setBusy(true);
    setMessage('');
    try {
      const how = await saveBackup();
      if (how === 'shared') setMessage('copy saved. keep it somewhere safe.');
      else if (how === 'downloaded') setMessage('copy downloaded. keep it somewhere safe.');
      setState(readState());
    } catch {
      setMessage("couldn't make a copy in this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMessage('');
    if (file.size > 12_000_000) {
      setMessage('that file is bigger than a backup should be.');
      return;
    }
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      setMessage(parsed.reason);
      return;
    }
    setPending({ backup: parsed.backup, draws: parsed.draws });
    setView('confirm');
  }

  function onRestore(mode: 'fill' | 'replace') {
    if (!pending) return;
    const { written } = restoreBackup(pending.backup, mode);
    setView('done');
    if (written === 0) {
      setMessage('nothing to add, this browser already has all of it.');
      return;
    }
    setMessage(`brought back ${written} saved items. reloading…`);
    setTimeout(() => window.location.reload(), 1200);
  }

  const label = state.due ? 'settings · checkpoint, save a copy?' : state.lastBackup ? `settings · backed up ${agoLabel(state.lastBackup)}` : 'settings';
  const lastCopy = state.lastBackup ? `last copy saved ${agoLabel(state.lastBackup)}` : 'no copy saved yet';

  return (
    <>
      <button
        type="button"
        onClick={openWindow}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        className="sg-osbtn sg-navbtn sg-savebtn relative flex items-center justify-center px-3 md:px-5 py-1.5 md:py-2 w-[4.6rem] md:w-[5.4rem]"
      >
        <span>settings</span>
        {(state.due || flash) && (
          <span
            aria-hidden="true"
            className={state.due && !flash ? 'animate-pulse' : ''}
            style={{ position: 'absolute', top: -4, right: -4, width: 8, height: 8, borderRadius: '50%', background: LIME, boxShadow: `0 0 0 2px ${INK}` }}
          />
        )}
      </button>

      {open && (
        <RetroWindow title="almanac settings" icon="monitor" width={290} onClose={() => setOpen(false)}>
          <div className="wd-dlg">
            {view === 'settings' && (
              <>
                <fieldset className="wd-grp">
                  <legend>readings</legend>
                  <RetroCheck
                    label="ai readings"
                    hint="a personal reading with each card"
                    checked={ai}
                    onChange={(on) => {
                      setAi(on);
                      setAiReadings(on);
                    }}
                  />
                  <RetroCheck
                    label="reversed cards"
                    hint="from your next draw"
                    checked={reversed}
                    onChange={(on) => {
                      setReversed(on);
                      setReversals(on);
                    }}
                  />
                </fieldset>

                <fieldset className="wd-grp">
                  <legend>location</legend>
                  <RetroCheck
                    label="use my location"
                    hint={hereBusy ? 'asking your browser…' : 'for sunrise and sunset where you are'}
                    checked={here}
                    disabled={hereBusy}
                    onChange={onLocation}
                  />
                  {hereRefused && <p className="wd-msg">your browser said no. allow location for this site in its settings, then try again.</p>}
                </fieldset>

                <fieldset className="wd-grp">
                  <legend>your garden</legend>
                  <p className="wd-msg">
                    saved in this browser only, nowhere else.
                    <br />
                    {lastCopy} · {state.draws} {state.draws === 1 ? 'draw' : 'draws'}
                  </p>
                  <div className="wd-btnrow">
                    <button type="button" className="wd-btn" onClick={onSave} disabled={busy}>
                      {canShare ? 'save a copy…' : 'export…'}
                    </button>
                    <button type="button" className="wd-btn" onClick={() => fileRef.current?.click()}>
                      restore…
                    </button>
                  </div>
                  <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
                  {!!message && <p role="status" className="wd-msg" style={{ marginTop: 6 }}>{message}</p>}
                </fieldset>

                <div className="wd-dlg-btns">
                  <button type="button" className="wd-btn is-default" onClick={() => setOpen(false)}>
                    close
                  </button>
                </div>
              </>
            )}

            {view === 'confirm' && pending && (
              <>
                <fieldset className="wd-grp">
                  <legend>found a copy</legend>
                  <p>
                    {pending.draws} {pending.draws === 1 ? 'draw' : 'draws'}
                    {pending.backup.createdAt && !Number.isNaN(Date.parse(pending.backup.createdAt))
                      ? `, saved ${new Date(pending.backup.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase()}`
                      : ''}
                    .
                  </p>
                  <div className="wd-btnrow">
                    <button type="button" className="wd-btn is-default" onClick={() => onRestore('fill')}>
                      add what&apos;s missing
                    </button>
                  </div>
                  <p className="wd-row-hint" style={{ marginTop: 4 }}>keeps everything on this device and only adds what it doesn&apos;t have.</p>
                  <div className="wd-btnrow">
                    <button type="button" className="wd-btn" onClick={() => onRestore('replace')}>
                      replace with this copy
                    </button>
                  </div>
                  <p className="wd-row-hint" style={{ marginTop: 4 }}>writes the copy over what&apos;s here, newer things included.</p>
                </fieldset>
                <div className="wd-dlg-btns">
                  <button type="button" className="wd-btn" onClick={() => { setPending(null); setView('settings'); }}>
                    cancel
                  </button>
                </div>
              </>
            )}

            {view === 'done' && (
              <>
                <p role="status">{message}</p>
                <div className="wd-dlg-btns">
                  <button type="button" className="wd-btn is-default" onClick={() => setOpen(false)}>
                    close
                  </button>
                </div>
              </>
            )}
          </div>
        </RetroWindow>
      )}
    </>
  );
}
