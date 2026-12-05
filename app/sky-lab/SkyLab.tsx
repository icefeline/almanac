'use client';

import { useState } from 'react';
import { SKY_FX } from '@/lib/utils/sky-fx';

/**
 * The sky lab. Every post-effect running at once on its own live sky, so they can
 * be compared at the same hour instead of one at a time behind the app. Each panel
 * is a real page (/sky-lab/panel), so what is shown here is exactly what the app
 * would draw. Click a panel's name to open it full screen.
 */
const HOURS: { label: string; sky: string | null }[] = [
  { label: 'now', sky: null },
  { label: 'dawn', sky: '06:30' },
  { label: 'morning', sky: '09:30' },
  { label: 'noon', sky: '13:00' },
  { label: 'golden', sky: '17:30' },
  { label: 'dusk', sky: '19:15' },
  { label: 'night', sky: '23:30' },
];

const NOTES: Record<string, string> = {
  none: 'the sky as it ships',
  'rgb split': 'red and blue pulled apart, breathing between one and three dots',
  aberration: 'a lens fringe: clear in the middle, splitting toward the edges',
  shear: 'rows sliding like heat haze, with a band that slips now and then',
  'pixel sort': 'a drifting band where bright runs sort downward, so clouds melt',
};

const type = { font: '18px/1.1 var(--font-vt323), monospace' } as const;
const mono = { font: '12px/1.4 var(--font-dm-mono), monospace', letterSpacing: '0.02em' } as const;

export default function SkyLab() {
  const [hour, setHour] = useState(0);
  const sky = HOURS[hour].sky;
  const src = (fx: string) => `/sky-lab/panel?fx=${encodeURIComponent(fx)}${sky ? `&sky=${sky}` : ''}`;

  return (
    <main style={{ minHeight: '100dvh', background: '#010179', color: '#F7F4E6', padding: '20px 16px 40px' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '8px 24px', marginBottom: 16 }}>
        <h1 style={{ ...type, fontSize: 40, margin: 0, textTransform: 'uppercase' }}>sky lab</h1>
        <p style={{ ...mono, margin: 0, opacity: 0.7 }}>post-effects on the live sky · dev only</p>
        <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginLeft: 'auto' }} aria-label="time of day">
          {HOURS.map((hr, i) => (
            <button
              key={hr.label}
              type="button"
              onClick={() => setHour(i)}
              aria-pressed={i === hour}
              style={{
                ...type,
                textTransform: 'uppercase',
                border: 0,
                padding: '6px 10px',
                cursor: 'pointer',
                background: i === hour ? '#C9F24E' : 'rgba(247,244,230,.1)',
                color: i === hour ? '#010179' : '#F7F4E6',
              }}
            >
              {hr.label}
            </button>
          ))}
        </nav>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))',
          gap: 16,
        }}
      >
        {SKY_FX.map((fx) => (
          <figure key={fx} style={{ margin: 0 }}>
            <div style={{ position: 'relative', aspectRatio: '16 / 10', overflow: 'hidden', outline: '1px dotted rgba(247,244,230,.4)' }}>
              {/* keyed on the hour so each panel reloads under the new sky */}
              <iframe
                key={`${fx}-${sky}`}
                src={src(fx)}
                title={`sky with ${fx}`}
                loading="lazy"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
              />
            </div>
            <figcaption style={{ display: 'flex', gap: 12, alignItems: 'baseline', marginTop: 8 }}>
              <a href={src(fx)} target="_blank" rel="noreferrer" style={{ ...type, color: '#C9F24E', textDecoration: 'none', textTransform: 'uppercase' }}>
                &gt; {fx}
              </a>
              <span style={{ ...mono, opacity: 0.7 }}>{NOTES[fx]}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}
