import { useState } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../../i18n/index.js';
function Field({ label, value }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-bold tracking-widest text-neutral-500">{label}</span>
      <span className="font-mono text-sm text-neutral-100">{value || '—'}</span>
    </div>
  );
}

// The flight plan's EOBT ("1125") is the filed departure time, always UTC -
// shown as "11:25 UTC" so it reads as a time at a glance (anything that isn't
// four digits is passed through unchanged rather than guessed at).
function formatUtcTime(hhmm) {
  const m = /^(\d{2})(\d{2})$/.exec(hhmm || '');
  return m ? `${m[1]}:${m[2]} UTC` : hhmm;
}

// Reads straight from the strip already in state (populated by the initial
// #FP fetch when the aircraft first appeared) so the overlay shows data
// instantly; onOpen additionally triggers a fresh #FP re-fetch in the
// background in case the flight plan was amended since then.
export default function FlightPlanOverlay({ strip, onOpen }) {
  const [open, setOpen] = useState(false);

  function handleOpen() {
    setOpen(true);
    onOpen();
  }

  return (
    <>
      <button
        className="flex h-8 w-8 items-center justify-center rounded-none border border-radar-line text-radar-cyan active:bg-radar-cyan/10"
        onClick={handleOpen}
        title={t('Show the flight plan')}
        aria-label={t('Show the flight plan')}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="8.01" />
          <line x1="12" y1="11" x2="12" y2="16" />
        </svg>
      </button>

      {/* Portalled to <body>: each strip row is wrapped (see
          InboundOutboundBoard's drag handle) in an opacity-60 div, and
          opacity<1 creates a new stacking context - without the portal this
          fixed z-50 popover gets trapped inside that per-strip context, so
          any strip rendered later in the list paints over it. */}
      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onPointerDown={() => setOpen(false)}
        >
          <div
            className="w-[420px] max-w-[90vw] rounded-none border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-radar-line px-4 py-2">
              <span className="font-mono text-base font-bold text-radar-cyan">{strip.callsign}</span>
              <button
                className="h-7 w-7 rounded-none border border-radar-line text-neutral-400 active:bg-radar-line"
                onClick={() => setOpen(false)}
                aria-label={t('Close')}
              >
                ×
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 p-4">
              <Field label="AIRCRAFT" value={strip.aircraftType} />
              <Field label="WAKE" value={strip.wakeTurbulence} />
              <Field label="DEP" value={strip.departure} />
              <Field label="ARR" value={strip.arrival} />
              <Field label="DEPARTURE TIME (EOBT)" value={formatUtcTime(strip.eobt)} />
              <Field label="ALTN" value={strip.alternate} />
              <Field label="RULES" value={strip.flightRules} />
              <Field label="EQUIPMENT" value={strip.equipment} />
              <Field label="CRUISE ALT" value={strip.cruiseAltitude} />
              <Field label="CRUISE SPD" value={strip.cruiseSpeed} />
            </div>
            <div className="border-t border-radar-line p-4">
              <Field label="ROUTE" value={strip.route} />
            </div>
            <div className="border-t border-radar-line p-4">
              <Field label="REMARKS" value={strip.remarks} />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
