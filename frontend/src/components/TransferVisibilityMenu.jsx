import { useState } from 'react';
import { createPortal } from 'react-dom';
import { airport } from '../airport/profile.js';

import { t } from '../i18n/index.js';
// Global, single-source-of-truth version of what used to be a per-strip
// gear-icon setting inside TransferControl.jsx: which currently-online
// neighbor stations to actually show in the "NEXT ATC" dropdown. Moved up
// here (App.jsx renders one of these in the header, next to Online
// Stations) so every strip's TransferControl reads the SAME filtered list.
//
// visibleStations is an INCLUDE list (App.jsx seeds it once from whoever's
// online the first time neighborAtc has data, then never auto-adds again -
// see its own comment for why this has to be include-, not exclude-based),
// so a brand new station that logs in mid-session shows up here UNCHECKED
// by default - visible in the menu (so it CAN be added), but not yet in the
// dropdown until the controller actually taps it.
//
// neighborAtc: the same background-polled global cache TransferControl/
// BaylistCoordControl read (see server.js's recomputeNeighborAtc) - read
// synchronously here too rather than fetched on open.
export default function TransferVisibilityMenu({ visibleStations, onChange, neighborAtc }) {
  const [open, setOpen] = useState(false);

  function toggle(station) {
    const next = new Set(visibleStations);
    if (next.has(station)) next.delete(station);
    else next.add(station);
    onChange(next);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="h-8 border border-radar-cyan bg-radar-cyan/10 px-3 font-mono text-xs font-bold tracking-wide text-radar-cyan"
        title={t('Set globally which online controllers appear in the NEXT ATC dropdown of every strip')}
      >
        ⚙ XFER-FILTER ({visibleStations.size})
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onPointerDown={() => setOpen(false)}
        >
          <div
            className="max-h-[60vh] w-72 overflow-y-auto rounded-none border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
              {t('NEXT ATC DROPDOWN: SHOW STATIONS')}
            </div>
            <p className="border-b border-radar-line px-3 py-2 font-mono text-[11px] leading-snug text-neutral-500">
              {t('Applies to all flight strips (global setting). Only affects what the XFER dropdown shows, not the online list itself. Newly logged-in {prefixes} controllers are ticked automatically; a manual untick stays until it is ticked here again.', {
                prefixes: airport().stationPrefixes.map((p) => `${p}_`).join('/'),
              })}
            </p>
            {neighborAtc.length === 0 && (
              <div className="px-3 py-3 text-sm text-neutral-500">{t('No online stations loaded.')}</div>
            )}
            {neighborAtc.map((s) => (
              <button
                key={s.station}
                onClick={() => toggle(s.station)}
                className="flex w-full items-center justify-between border-b border-radar-line px-3 py-2 text-left last:border-b-0 active:bg-radar-line"
              >
                <span className="font-mono text-sm text-neutral-200">{s.station}</span>
                <span
                  className={`flex h-6 w-6 items-center justify-center border font-mono text-xs font-bold ${
                    visibleStations.has(s.station)
                      ? 'border-radar-green bg-radar-green/20 text-radar-green'
                      : 'border-neutral-700 text-neutral-700'
                  }`}
                >
                  {visibleStations.has(s.station) ? '✓' : ''}
                </span>
              </button>
            ))}
            <button
              className="block w-full border-t border-radar-line px-4 py-3 text-center font-mono text-xs font-bold text-neutral-400 active:bg-radar-line"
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
