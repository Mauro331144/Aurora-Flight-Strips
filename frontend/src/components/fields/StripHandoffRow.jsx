import HandoffControls from './HandoffControls.jsx';
import TransferControl from './TransferControl.jsx';
import LocateButton from './LocateButton.jsx';
import FlightPlanOverlay from './FlightPlanOverlay.jsx';
import TextMacroMenu from './TextMacroMenu.jsx';
import VfrLanguageToggle from './VfrLanguageToggle.jsx';
import StandbyButton from './StandbyButton.jsx';
import BaylistCoordControl from './BaylistCoordControl.jsx';
import { onBoard, boardDirectionFor, reactivatePatch } from '../../utils/boardFilter.js';
import { useSetting } from '../../settings/store.js';
import { airport } from '../../airport/profile.js';

import { t } from '../../i18n/index.js';
const reactivateClass =
  'h-8 flex-shrink-0 border border-radar-cyan bg-radar-cyan/10 px-2 font-mono text-[11px] font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/20';

// Row 3 of FlightStrip: handoff/comms/misc. Extracted verbatim from
// FlightStrip.jsx (no behavior/markup change) purely to keep that file under
// a readable size - see its own comments for the "why" behind each piece,
// unchanged here. HandoffControls/LocateButton/FlightPlanOverlay/
// VfrLanguageToggle/the archived-restore button stay OUTSIDE the lock below -
// ASSUME is exactly the one action that must stay reachable to make a strip
// "mine" in the first place, Locate/Flight-Plan are read-only-ish, and
// VfrLanguageToggle/REAKTIVIEREN are purely local notes, never sent to Aurora.
export default function StripHandoffRow({
  strip,
  isMine,
  isEffectiveVfr,
  isTextOnlyPilot,
  alreadyQueued,
  baylist,
  effectiveGroups,
  neighborAtc,
  visibleStations,
  ownCallsign,
  actions,
  patch,
  handleTransfer,
}) {
  // The board's inbound window is a setting (15/30/45/60) - what counts as "not on the board" follows it.
  const windowMin = useSetting((s) => s.board.inboundWindowMin);
  return (
    <div className="flex flex-wrap items-center gap-1 px-1.5 py-1">
      <HandoffControls
        assumedStation={strip.assumedStation}
        ownCallsign={ownCallsign}
        // No local timestamp here any more: assumedAt (the board's order key
        // for "assumed by me", see utils/boardOrder.js) is stamped server-side
        // the moment Aurora reports the strip as mine - which also covers
        // assumptions made in Aurora itself or before a restart, and keeps
        // every device on the server's clock.
        onAssume={() => actions.assume(strip.callsign)}
        // RELEASE means "fully done with this strip", not just "let someone
        // else assume it": the server clears the labels (in Aurora, while the
        // aircraft is still assumed), releases it and takes the strip off the
        // active board - always recoverable via the REAKTIVIEREN button below,
        // and it comes back by itself when it is handed back to this station.
        // One event, because the three steps used to be three events that
        // raced each other (see server.js strip:release).
        onRelease={() => actions.release(strip.callsign)}
      />
      <LocateButton onLocate={() => actions.locate(strip.callsign)} />
      <FlightPlanOverlay strip={strip} onOpen={() => actions.fetchFlightPlan(strip.callsign)} />
      {isEffectiveVfr && <VfrLanguageToggle strip={strip} onPatch={patch} />}

      <div className={`flex flex-wrap items-center gap-1 ${isMine ? '' : 'pointer-events-none opacity-40'}`}>
        <TextMacroMenu
          primaryFreq={isTextOnlyPilot}
          onSend={(text) =>
            isTextOnlyPilot
              ? actions.sendPrimaryFrequency(strip.callsign, text)
              : actions.sendMacro(strip.callsign, text)
          }
        />
        <BaylistCoordControl
          strip={strip}
          baylist={baylist}
          effectiveGroups={effectiveGroups}
          onRequest={actions.baylistRequest}
          onRespond={actions.baylistRespond}
          onPatch={patch}
          neighborAtc={neighborAtc}
        />
        {strip.nextStation && (
          <span className="flex-shrink-0 whitespace-nowrap font-mono text-[10px] text-neutral-500">
            → {strip.nextStation}
            {strip.nextStationFreq ? ` ${strip.nextStationFreq}` : ''}
          </span>
        )}
        <TransferControl
          onTransfer={handleTransfer}
          neighborAtc={neighborAtc}
          visibleStations={visibleStations}
        />
        <StandbyButton
          queued={alreadyQueued}
          onAdd={(reason) => actions.standbyAdd(strip.callsign, reason)}
          onRemove={() => actions.standbyRemove(strip.callsign)}
        />
        <button
          className="h-8 flex-shrink-0 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-hover"
          onClick={() => actions.clearLabel(strip.callsign)}
          title={t('Clear altitude, speed and waypoint (also in Aurora)')}
        >
          CLR LBL
        </button>
      </div>

      {/* Everything the active board doesn't show (archived, an inbound outside
          the 30 min window, a flight whose plan hasn't arrived) can be put
          onto it from the Global List. The side comes from the flight plan;
          without an EDDF side the controller picks it. */}
      {!onBoard(strip, windowMin) &&
        (boardDirectionFor(strip) ? (
          <button
            className={reactivateClass}
            onClick={() => patch(reactivatePatch(strip, boardDirectionFor(strip), windowMin))}
            title={t('Bring it back into the active strip view (e.g. missed approach, return to stand)')}
          >
            {t('↩ REACTIVATE')}
          </button>
        ) : (
          ['inbound', 'outbound'].map((direction) => (
            <button
              key={direction}
              className={reactivateClass}
              onClick={() => patch(reactivatePatch(strip, direction, windowMin))}
              title={t('The flight plan does not name {icao} - bring it into the active strip view as {side}', {
                icao: airport().icao,
                side: direction === 'inbound' ? 'Inbound' : 'Outbound',
              })}
            >
              {t('↩ AS')} {direction === 'inbound' ? 'INBOUND' : 'OUTBOUND'}
            </button>
          ))
        ))}
    </div>
  );
}
