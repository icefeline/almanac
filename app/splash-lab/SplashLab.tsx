'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Splash, { SPLASH_VARIANTS, type SplashVariant } from '../components/splash/Splash';

const NOTES: Record<SplashVariant, string> = {
  spill: 'the tear sheet now · the splat as marbled ink · lime and cobalt meeting at a thin seam, gliding',
  splat: 'the first one · cobalt ink, grainy bleed, scratchy outline off register',
  cyanotype: 'sun print · a perforated stamp of blue, the splash left as bare paper',
  net: 'glowing cell line over a lime halftone field',
  'two-up': 'ink drawing in place, the cobalt print landed off to one side',
  overprint: 'riso · a cobalt pass and a lime pass, multiplied where they cross',
};

const DAY = { '--t-ink': '#15200F', '--t-paper': '#F3F0E7', '--accent-c': '#2B35D6', '--lime-c': '#C9F24E' };
const NIGHT = { '--t-ink': '#F3F0E7', '--t-paper': '#14201A', '--accent-c': '#C9F24E', '--lime-c': '#2B35D6' };

export default function SplashLab() {
  const [night, setNight] = useState(false);
  const [day, setDay] = useState(new Date().getDate());
  const [shuffle, setShuffle] = useState(0);
  const [wide, setWide] = useState(false);
  // ?only=spill shows just that one, big, to judge its texture up close
  const [only, setOnly] = useState<SplashVariant | null>(null);
  useEffect(() => {
    const o = new URLSearchParams(location.search).get('only');
    if (o && (SPLASH_VARIANTS as string[]).includes(o)) setOnly(o as SplashVariant);
  }, []);
  const vars = night ? NIGHT : DAY;
  const paper = vars['--t-paper'];
  const seed = day * 31 + shuffle * 1009;
  const aspect = wide ? 1.6 : 1;

  return (
    <main data-night={night ? '' : undefined} style={{ minHeight: '100vh', background: night ? '#0b120e' : '#dcd8cc', padding: 24, fontFamily: 'ui-monospace, monospace', fontSize: 12, color: night ? '#ddd' : '#222' }}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
        <strong>splash lab</strong>
        <label>
          day{' '}
          <input type="number" min={1} max={31} value={day} onChange={(e) => setDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))} style={{ width: 48 }} />
        </label>
        <button onClick={() => setShuffle((s) => s + 1)}>new shape</button>
        <label>
          <input type="checkbox" checked={night} onChange={(e) => setNight(e.target.checked)} /> night
        </label>
        <label>
          <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} /> wide sheet
        </label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: only ? 'min(100%, 82vh)' : `repeat(auto-fill, minmax(${wide ? 520 : 360}px, 1fr))`, gap: 20 }}>
        {(only ? [only] : SPLASH_VARIANTS).map((v) => (
          <figure key={v} style={{ margin: 0 }}>
            <div
              style={{
                ...(vars as CSSProperties),
                background: paper,
                aspectRatio: `${aspect} / 1`,
                padding: '14%',
                position: 'relative',
                boxShadow: '0 1px 0 rgba(0,0,0,.15), 0 6px 18px rgba(0,0,0,.12)',
              }}
            >
              <div style={{ position: 'absolute', inset: '14%', transform: 'translate(-3%, 3%)', opacity: 0.85 }}>
                <Splash variant={v} day={day + 1} seed={seed + 31} aspect={aspect} paper={paper} ghost />
              </div>
              <div style={{ position: 'absolute', inset: '14%' }}>
                <Splash variant={v} day={day} seed={seed} aspect={aspect} paper={paper} />
              </div>
            </div>
            <figcaption style={{ marginTop: 8 }}>
              <b>{v}</b> — {NOTES[v]}
            </figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}
