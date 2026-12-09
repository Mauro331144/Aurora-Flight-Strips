import { useState } from 'react';
import { createPortal } from 'react-dom';
import { formatFrequency } from '../../utils/frequency.js';

import { t } from '../../i18n/index.js';
// 2-step transfer: the dropdown only pre-selects "Next ATC" (local state,
// nothing sent yet); a separate, explicit tap on XFER actually fires #TRTR.
// neighborAtc (Aurora's #ATC/#ATCT merged with the IVAO Whazzup tracker,
// online stations only - see server.js's recomputeNeighborAtc) is a global,
// background-polled cache read synchronously here - opening the popover used
// to wait on a live Aurora round-trip every time, which is the opposite of
// what a <10ms ATC dropdown needs; the backend now keeps this warm instead.
//
// visibleStations: which online stations to actually show in the dropdown -
// a Set, lifted up to App.jsx/TransferVisibilityMenu.jsx as one global
// setting (see that component's header comment) instead of each strip
// keeping its own local/localStorage copy, so configuring it once (via the
// header's XFER-FILTER menu) applies to every strip immediately, not just
// strips mounted after the change.
export default function TransferControl({ onTransfer, neighborAtc, visibleStations }) {
  const [open, setOpen] = useState(false);
  const [preselected, setPreselected] = useState(null); // { station, freq }

  function handlePreselect(station, freq) {
    setPreselected({ station, freq });
    setOpen(false);
  }

  // Aborts client-side rather than firing #TRTR with an incomplete station -
  // per the official protocol doc (re-checked this round), #TRTR's only
  // arguments are CALLSIGN;STATION, no frequency field at all, so a blank
  // *frequency* has no bearing on whether the actual Aurora command is
  // valid (freq is purely local display state, see nextStationFreq) and
  // deliberately isn't gated on here - only station, the one field #TRTR
  // actually sends, is checked.
  function handleExecute() {
    if (!preselected?.station?.trim()) return;
    onTransfer(preselected.station, preselected.freq);
    setPreselected(null);
  }

  const filteredStations = neighborAtc.filter((s) => visibleStations.has(s.station));

  return (
    <div className="flex items-center gap-0.5">
      <button
        className="flex h-8 min-w-[92px] flex-col items-center justify-center rounded-none border border-radar-cyan bg-radar-inset px-2 font-mono font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
        onClick={() => setOpen(true)}
        title={t('Preselect the next ATC')}
      >
        <span className="text-xs">{preselected ? preselected.station : 'NEXT ATC'}</span>
        {preselected?.freq && (
          <span className="font-mono text-[9px] font-normal tabular-nums text-radar-cyan/70">
            {preselected.freq}
          </span>
        )}
      </button>
      <button
        disabled={!preselected}
        onClick={handleExecute}
        className={`h-8 rounded-none border px-2 font-mono text-xs font-bold tracking-wide ${
          preselected
            ? 'border-radar-amber bg-radar-amber-solid text-black active:opacity-80'
            : 'border-neutral-800 text-neutral-700'
        }`}
      >
        XFER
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
            className="max-h-[60vh] w-64 overflow-y-auto rounded-none border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
              {t('PRESELECT NEXT ATC')}
            </div>
            {filteredStations.length === 0 && (
              <div className="px-3 py-3 text-sm text-neutral-500">
                {neighborAtc.length === 0
                  ? t('No controllers online.')
                  : t('All controllers online are hidden (see the XFER filter in the header).')}
              </div>
            )}
            {filteredStations.map((s) => (
              <button
                key={s.station}
                className="flex w-full items-center justify-between border-b border-radar-line px-3 py-3 text-left font-mono text-sm last:border-b-0 active:bg-radar-line"
                onClick={() => handlePreselect(s.station, formatFrequency(s.freq))}
              >
                <span className={s.inTransferList ? 'text-radar-amber' : 'text-neutral-200'}>{s.station}</span>
                <span className="text-neutral-500">{formatFrequency(s.freq)}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
