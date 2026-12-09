import { useState } from 'react';
import { createPortal } from 'react-dom';
import { formatFrequency } from '../../utils/frequency.js';

import { t } from '../../i18n/index.js';
// Approach-only (top-down: effectiveGroups.has('approach'), see
// constants/topDown.js): coordinates via Aurora's native Baylist (#BAY).
// Incoming offers are matched to this strip purely by callsign - the list
// has no concept of "addressed to my station" this tool can resolve (that
// would need this connector's own station identity, which #CONN's
// documented ambiguity means it deliberately doesn't determine, see
// README) - so every approach position sees every open offer for a strip
// it's looking at. Once responded to, the outcome is written to
// strip.baylistStatus via patchLocal and stays visible permanently, even
// after the live #BAY entry itself rotates out of Aurora's list - the
// brief specifically asks for a persistent strip-level record, not just a
// transient live indicator.
export default function BaylistCoordControl({ strip, baylist, effectiveGroups, onRequest, onRespond, onPatch, neighborAtc }) {
  const [showCoordForm, setShowCoordForm] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustText, setAdjustText] = useState('');

  if (!effectiveGroups.has('approach')) return null;

  const incoming = (baylist || []).find((b) => b.callsign === strip.callsign);
  const status = strip.baylistStatus;

  function respond(action) {
    if (!incoming) return;
    onRespond(incoming.sender, strip.callsign, action, action === 'adjust' ? adjustText : undefined);
    onPatch({
      baylistStatus:
        action === 'adjust' ? { type: 'adjusted', text: adjustText } : { type: action === 'accept' ? 'accepted' : 'rejected' },
    });
    setAdjustOpen(false);
    setAdjustText('');
  }

  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      {incoming && !status && (
        <div className="flex items-center gap-1 border border-radar-amber bg-radar-amber/10 px-1.5 py-1">
          <span className="animate-pulse font-mono text-[10px] font-bold text-radar-amber" title={incoming.text1}>
            BAY {incoming.sender}
          </span>
          <button
            className="h-6 border border-radar-green px-1.5 font-mono text-[10px] font-bold text-radar-green active:bg-radar-green/10"
            onClick={() => respond('accept')}
          >
            ACC
          </button>
          <button
            className="h-6 border border-red-700 px-1.5 font-mono text-[10px] font-bold text-red-400 active:bg-red-950"
            onClick={() => respond('reject')}
          >
            REJ
          </button>
          <button
            className="h-6 border border-radar-cyan px-1.5 font-mono text-[10px] font-bold text-radar-cyan active:bg-radar-cyan/10"
            onClick={() => setAdjustOpen((v) => !v)}
          >
            ADJ
          </button>
          {adjustOpen && (
            <>
              <input
                className="h-6 w-28 border border-radar-line bg-radar-inset-strong px-1 font-mono text-[10px] text-neutral-100 focus:outline-none"
                placeholder={t('Counter-proposal...')}
                value={adjustText}
                onChange={(e) => setAdjustText(e.target.value)}
              />
              <button
                className="h-6 border border-radar-cyan bg-radar-cyan-solid px-1.5 font-mono text-[10px] font-bold text-black"
                onClick={() => respond('adjust')}
              >
                OK
              </button>
            </>
          )}
        </div>
      )}

      {status && (
        <span
          className={`border px-1.5 py-1 font-mono text-[10px] font-bold ${
            status.type === 'accepted'
              ? 'border-radar-green text-radar-green'
              : status.type === 'rejected'
              ? 'border-red-700 text-red-400'
              : 'border-radar-cyan text-radar-cyan'
          }`}
          title={status.type === 'adjusted' ? status.text : undefined}
        >
          BAY {status.type === 'accepted' ? 'ACC' : status.type === 'rejected' ? 'REJ' : `ADJ: ${status.text}`}
        </span>
      )}

      <button
        className="h-8 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-hover"
        onClick={() => setShowCoordForm(true)}
        title={t('Send the coordination to the next ATC')}
      >
        COORD
      </button>

      {showCoordForm && (
        <CoordForm
          strip={strip}
          neighborAtc={neighborAtc}
          onSend={(station, altitude, waypoint) => {
            onRequest(station, strip.callsign, `ALT ${altitude || '---'}`, `DCT ${waypoint || '---'}`);
          }}
          onClose={() => setShowCoordForm(false)}
        />
      )}
    </div>
  );
}

// Receiver dropdown is online-stations-only (neighborAtc, same background-
// polled global cache the Transfer popover reads - see server.js's
// recomputeNeighborAtc), altitude and waypoint are their own dedicated
// fields rather than one freeform text box, and nothing is sent to Aurora
// until "SEND COORD" is explicitly tapped - the form only ever builds local
// draft state before then.
function CoordForm({ strip, neighborAtc, onSend, onClose }) {
  const [station, setStation] = useState(null);
  const [altitude, setAltitude] = useState('');
  const [waypoint, setWaypoint] = useState('');
  const stations = neighborAtc;

  const canSend = Boolean(station) && (altitude.trim() || waypoint.trim());

  // Portalled to <body>: each strip row is wrapped (see InboundOutboundBoard's
  // drag handle) in an opacity-60 div, and opacity<1 creates a new stacking
  // context - without the portal this fixed z-50 popover gets trapped inside
  // that per-strip context, so any strip rendered later in the list paints
  // over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onPointerDown={onClose}>
      <div
        className="w-full max-w-sm border border-radar-line bg-radar-panel"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
          COORD – {strip.callsign}
        </div>

        <div className="p-3">
          <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
            {t('RECIPIENT (online only)')}
          </span>
          <div className="mb-3 max-h-32 overflow-y-auto border border-radar-line">
            {stations.length === 0 && (
              <div className="px-3 py-3 font-mono text-sm text-neutral-500">{t('No controllers online.')}</div>
            )}
            {stations.map((s) => (
              <button
                key={s.station}
                onClick={() => setStation(s.station)}
                className={`flex w-full items-center justify-between border-b border-radar-line px-3 py-2 text-left font-mono text-sm last:border-b-0 ${
                  station === s.station ? 'bg-radar-amber-solid text-black' : 'text-neutral-200 active:bg-radar-line'
                }`}
              >
                <span>{s.station}</span>
                <span className={station === s.station ? '' : 'text-neutral-500'}>{formatFrequency(s.freq)}</span>
              </button>
            ))}
          </div>

          <label className="mb-3 block">
            <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
              {t('REQUESTED ALTITUDE')}
            </span>
            <input
              className="h-9 w-full border border-radar-line bg-radar-inset px-2 font-mono text-sm text-neutral-100 focus:border-radar-cyan focus:outline-none"
              inputMode="numeric"
              placeholder={t('e.g. 100 (FL100)')}
              value={altitude}
              onChange={(e) => setAltitude(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>

          <label className="mb-3 block">
            <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
              {t('REQUESTED WAYPOINT (DIRECT)')}
            </span>
            <input
              className="h-9 w-full border border-radar-line bg-radar-inset px-2 font-mono text-sm uppercase text-neutral-100 focus:border-radar-cyan focus:outline-none"
              placeholder={t('e.g. DEBHI')}
              value={waypoint}
              onChange={(e) => setWaypoint(e.target.value.toUpperCase())}
            />
          </label>

          <div className="flex gap-1.5">
            <button
              className="h-10 flex-1 border border-radar-line font-mono text-xs font-bold text-neutral-300 active:bg-radar-line"
              onClick={onClose}
            >
              {t('Cancel')}
            </button>
            <button
              disabled={!canSend}
              className={`h-10 flex-1 border font-mono text-xs font-bold tracking-wide ${
                canSend
                  ? 'border-radar-amber bg-radar-amber-solid text-black active:opacity-80'
                  : 'border-neutral-800 text-neutral-700'
              }`}
              onClick={() => {
                onSend(station, altitude, waypoint);
                onClose();
              }}
            >
              SEND COORD
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
