import { useEffect, useState } from 'react';
import { ATC_POSITION_GROUPS } from '../constants/atcPositions.js';

const STORAGE_KEY = 'aurora-connector.atcPosition';

// Deliberately per-device (localStorage), not synced via the backend - each
// iPad/controller picks their own seat independently, unlike Runway Config
// which genuinely must be the same for everyone. See RunwayConfigToggle.jsx.
export function useAtcPosition() {
  const [position, setPosition] = useState(() => localStorage.getItem(STORAGE_KEY) || 'Delivery');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, position);
  }, [position]);

  return [position, setPosition];
}

function groupOf(position) {
  return ATC_POSITION_GROUPS.find((g) => g.positions.includes(position)) || ATC_POSITION_GROUPS[0];
}

// Two-tier tabs: a top row of the 4 role families, a second row of that
// family's specific seats. Kept as plain buttons (no native <select>) so the
// sharp-corners rule holds - see the note in the old LabeledSelect-based
// version this replaces.
export default function ATCPositionSelector({ value, onChange }) {
  const activeGroup = groupOf(value);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex border border-radar-line">
        {ATC_POSITION_GROUPS.map((g) => (
          <button
            key={g.key}
            onClick={() => onChange(g.positions[0])}
            className={`h-7 px-3 font-mono text-[11px] font-bold tracking-wide ${
              g.key === activeGroup.key
                ? 'bg-radar-cyan-solid text-black'
                : 'bg-radar-inset text-radar-cyan active:bg-radar-cyan/10'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>
      {activeGroup.positions.length > 1 && (
        <div className="flex flex-wrap border border-radar-line">
          {activeGroup.positions.map((pos) => (
            <button
              key={pos}
              onClick={() => onChange(pos)}
              className={`h-7 px-2 font-mono text-[11px] font-bold tracking-wide ${
                pos === value
                  ? 'bg-radar-amber-solid text-black'
                  : 'bg-radar-inset text-radar-amber active:bg-radar-amber/10'
              }`}
            >
              {pos}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
