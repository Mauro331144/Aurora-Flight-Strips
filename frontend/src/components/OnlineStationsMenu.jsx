import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ATC_POSITION_GROUPS } from '../constants/atcPositions.js';

import { t } from '../i18n/index.js';
// Top-down "who else is staffed" checklist. Genuinely global (see
// server.js's onlineStations) - every controller's inherited UI rights need
// to agree on the same answer. The controller's own current seat doesn't
// need checking here - App.jsx always folds it in automatically (see
// topDown.effectiveGroupsFor/effectiveSlicesFor).
//
// Same granularity as ATCPositionSelector's own seat picker (all 12
// ATC_POSITION_GROUPS positions, not just the 4 top-level groups) - marking
// e.g. "Süd Approach" here (rather than all of "Approach") lets a seat
// holding "Approach Gesamt" keep covering "Nord Approach"/Arrival/Departure
// while ceding just that one slice (see topDown.effectiveSlicesFor).
export default function OnlineStationsMenu({ onlineStations, onChange }) {
  const [open, setOpen] = useState(false);
  const online = new Set(onlineStations);

  function toggle(key) {
    const next = online.has(key) ? onlineStations.filter((g) => g !== key) : [...onlineStations, key];
    onChange(next);
  }

  return (
    <>
      <button
        className="h-8 border border-radar-line px-3 font-mono text-xs font-bold tracking-wide text-neutral-400 active:bg-radar-hover"
        onClick={() => setOpen(true)}
        title={t('Which other stations are staffed? Controls the top-down inheritance')}
      >
        ONLINE STATIONS
      </button>
      {/* Portalled to <body> for consistency with this app's other fixed
          z-50 popovers (see SpeedPicker.jsx) - this menu is only ever
          rendered from the App header rather than inside a per-strip
          opacity-60 wrapper, but portalling means that stays true even if
          the header's own layout changes later. */}
      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onPointerDown={() => setOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-80 flex-col border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex-shrink-0 border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
              ONLINE STATIONS (Top-Down)
            </div>
            <p className="flex-shrink-0 border-b border-radar-line px-3 py-2 font-mono text-[11px] leading-snug text-neutral-500">
              {t('Tick which other positions are currently staffed. A position nobody staffs is taken over automatically by the next one up (APP > TWR > GND > DEL). Within a group, the whole-group position only covers the sectors nobody staffs separately.')}
            </p>
            <div className="overflow-y-auto">
              {ATC_POSITION_GROUPS.map((group) => (
                <div key={group.key}>
                  <div className="border-b border-radar-line bg-radar-inset px-3 py-1 font-mono text-[10px] font-bold tracking-widest text-neutral-500">
                    {group.label.toUpperCase()}
                  </div>
                  {group.positions.map((position) => (
                    <button
                      key={position}
                      onClick={() => toggle(position)}
                      className="flex w-full items-center justify-between border-b border-radar-line px-4 py-2.5 text-left active:bg-radar-line"
                    >
                      <span className="font-mono text-sm font-bold text-neutral-200">{position}</span>
                      <span
                        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center border font-mono text-xs font-bold ${
                          online.has(position)
                            ? 'border-radar-green bg-radar-green/20 text-radar-green'
                            : 'border-neutral-700 text-neutral-700'
                        }`}
                      >
                        {online.has(position) ? '✓' : ''}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <button
              className="block w-full flex-shrink-0 border-t border-radar-line px-4 py-3 text-center font-mono text-xs font-bold text-neutral-400 active:bg-radar-line"
              onClick={() => setOpen(false)}
            >
              {t('Close')}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
