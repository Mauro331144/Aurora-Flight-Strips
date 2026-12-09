import { useState } from 'react';
import { airport } from '../../airport/profile.js';
import { t } from '../../i18n/index.js';

// Once per device and airport: which airport this connector works for - and the way to another one. Whoever works at this
// airport taps "this is correct"; anybody else is one tap from the airport tab, which leads through setting up a new one.
const SEEN_KEY = 'aurora-connector.airportSeen';

const seenBefore = (icao) => {
  try {
    return localStorage.getItem(SEEN_KEY) === icao;
  } catch {
    return true; // storage off: a banner that could never stay dismissed would only be in the way
  }
};

export default function AirportBanner({ onChoose }) {
  const { icao, name } = airport();
  const [hidden, setHidden] = useState(() => seenBefore(icao));
  if (hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, icao);
    } catch {
      // storage off: it shows again at the next start, nothing else
    }
    setHidden(true);
  };

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-radar-cyan bg-radar-cyan/10 px-6 py-2">
      <span className="font-mono text-xs font-bold tracking-widest text-radar-cyan">{icao}</span>
      <span className="font-mono text-xs text-neutral-200">{t('This connector works for {name}. Not your airport?', { name })}</span>
      <button
        className="h-8 border border-radar-cyan px-3 font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
        onClick={() => {
          dismiss();
          onChoose();
        }}
      >
        {t('CHOOSE AIRPORT')}
      </button>
      <button className="h-8 border border-radar-line px-3 font-mono text-xs font-bold tracking-wide text-neutral-300 active:bg-radar-line" onClick={dismiss}>
        {t('THIS IS CORRECT')}
      </button>
    </div>
  );
}
