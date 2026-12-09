import { memo, useEffect, useRef, useState } from 'react';
import { formatFL } from './fields/FlightLevelPicker.jsx';
import SquawkButton from './fields/SquawkButton.jsx';
import SidStarPicker from './fields/SidStarPicker.jsx';
import PushbackPicker from './fields/PushbackPicker.jsx';
import TaxiIntersectionPicker from './fields/TaxiIntersectionPicker.jsx';
import ClearanceGuardModal from './fields/ClearanceGuardModal.jsx';
import WtcBadge from './fields/WtcBadge.jsx';
import EmergencyButton from './fields/EmergencyButton.jsx';
import EmergencyModal from './fields/EmergencyModal.jsx';
import GoAroundButton from './fields/GoAroundButton.jsx';
import VfrIfrToggle from './fields/VfrIfrToggle.jsx';
import StripAssignmentRow from './fields/StripAssignmentRow.jsx';
import StripHandoffRow from './fields/StripHandoffRow.jsx';
import {
  isNordwestbahnRestricted,
  goAroundWaypointForRunway,
  goAroundRunway,
  resolveGoAroundTarget,
  GO_AROUND_ALTITUDE_FT,
  VFR_CLEARED_ALTITUDE_FT,
} from '../constants/eddfProcedures.js';
import { effectiveGroupsFor } from '../constants/topDown.js';
import { cn } from '../lib/utils.js';
import { decodeOperator } from '../utils/operator.js';
import { squawkMismatch } from '../utils/squawk.js';
import { useSetting } from '../settings/store.js';

import { t } from '../i18n/index.js';
// Which settings switch guards which clearance (settings menu, tab WARNUNGEN &
// TON): a squawk deviation warning at PUSH/TAXI/LINEUP/TO, a plain
// confirmation before TO and CLRD APP.
const SQUAWK_SWITCH = { push: 'squawkPush', taxi: 'squawkTaxi', lineup: 'squawkLineup', takeoff: 'squawkTakeoff' };
const CONFIRM_SWITCH = { takeoff: 'confirmTakeoff', approach: 'confirmApproach' };

// iCAS-artige Statusfarbe als schmaler linker Akzentrahmen statt vollflächig
// eingefärbtem Hintergrund - bleibt minimalistisch und stört die eigenen
// Wert-Farben (amber=zugewiesen/grün=live/cyan=Identität) im Streifen selbst
// nicht. Prioritätsreihenfolge (höchste zuerst): Notfall schlägt alles;
// Standby ist ein bewusst vom Lotsen gesetztes Flag, daher vor "nur inbound";
// "inbound & noch nicht assumed" signalisiert "braucht bald Aufmerksamkeit"
// und verschwindet, sobald assumed (dann übernimmt die bestehende
// opacity-Dimmung in InboundOutboundBoard/SortableStrip die "under control"-
// Helligkeit); "muted" ist für Kontexte außerhalb der eigenen Board-Liste
// gedacht (aktuell: GlobalFallbackList - "andere Sektoren/global"). Über
// cn() zusammengesetzt statt einzelner früher return-Strings: das eigentlich
// Konfliktträchtige daran ist `border` vs. `border-2` im Notfall-Fall - ohne
// twMerge würden beide Klassen im String landen und sich auf die (fragile,
// nur an der Quellreihenfolge im CSS hängende) Cascade verlassen, welche
// gewinnt. cn() löst das explizit auf.
function stripAccentClass({ emergency, queued, inbound, assumed, muted }) {
  return cn(
    'border',
    emergency ? 'border-2 border-red-500' : 'border-radar-line',
    !emergency && queued && 'border-l-4 border-l-purple-500',
    !emergency && !queued && inbound && !assumed && 'border-l-4 border-l-blue-500',
    !emergency && !queued && muted && 'opacity-70'
  );
}

// Memoized: InboundOutboundBoard renders one of these per strip, and
// App.jsx's useAuroraSocket state updates on every single Aurora poll tick
// (position updates every ~2s per known aircraft, see AuroraSyncService) -
// without this, every tick re-rendered every strip on the board, not just
// the one whose data actually changed. Works because the props that matter
// here are already reference-stable across an unrelated update: StripStore
// keeps every OTHER callsign's strip object untouched when one changes (see
// StripStore.upsertPosition's shallow Map copy), and actions/waypoints/
// sidTable/etc. are each their own independent state slice in
// useAuroraSocket, not one shared object that changes wholesale on any
// event. The one known gap: whazzupPilots is a fresh object on every IVAO
// Tracker poll (~30s, far less frequent than Aurora's own position ticks),
// so a whazzup tick still re-renders every strip - not worth chasing given
// how infrequent that is relative to what this fixes.
function FlightStrip({
  strip,
  waypoints,
  atcPosition,
  onlineStations,
  runwayConfig,
  sidTable,
  direction,
  lvpActive,
  baylist,
  standbyQueue,
  whazzupPilots,
  airlines,
  qdmPair,
  onQdmToggle,
  actions,
  muted = false,
  visibleStations,
  neighborAtc,
  ownCallsign,
  showGate = false,
  avoidRwy18 = false,
}) {
  const warnings = useSetting((s) => s.warnings);
  const autoCollapse = useSetting((s) => s.view.autoCollapse);
  const [showSidStar, setShowSidStar] = useState(false);
  const [showPushback, setShowPushback] = useState(false);
  const [showTaxiPicker, setShowTaxiPicker] = useState(false);
  const [pendingGuard, setPendingGuard] = useState(null); // the clearance waiting behind the guard dialog
  const [showEmergency, setShowEmergency] = useState(false);
  const squawkAssignedNow = Boolean(strip.ssrLabel);
  // "Streifen nach vergebenem Squawk einklappen" (settings): collapsed from the
  // start when the squawk is already there, when the setting is switched on
  // while it is, and when the squawk gets assigned while the strip is on
  // screen - a manual expand afterwards stays expanded.
  const [collapsed, setCollapsed] = useState(autoCollapse && squawkAssignedNow);
  const hadSquawk = useRef(squawkAssignedNow);
  const hadAutoCollapse = useRef(autoCollapse);
  useEffect(() => {
    const justEnabled = autoCollapse && !hadAutoCollapse.current;
    const justAssigned = autoCollapse && squawkAssignedNow && !hadSquawk.current;
    if ((justEnabled && squawkAssignedNow) || justAssigned) setCollapsed(true);
    hadAutoCollapse.current = autoCollapse;
    hadSquawk.current = squawkAssignedNow;
  }, [autoCollapse, squawkAssignedNow]);
  const isDeparture = direction === 'outbound';

  // Gating for "not mine yet" (see the locked-controls wrapper further
  // down): null ownCallsign means "#CONN hasn't answered (or isn't
  // available) yet" - deliberately NOT locking in that case, since an
  // unverifiable "who am I" must fail open (usable) rather than silently
  // locking every strip in the app if Aurora's #CONN response is ever
  // unavailable. A strip nobody has assumed at all (assumedStation empty)
  // is locked exactly like one assumed by someone else - "not yet mine" is
  // the same state either way.
  const isMine = !ownCallsign || strip.assumedStation === ownCallsign;

  // Top-down: which role-groups THIS seat effectively covers right now,
  // folding in anything absorbed from an unstaffed lower station (see
  // constants/topDown.js + App.jsx's OnlineStationsMenu). Every role-gated
  // control below reads this instead of comparing atcPosition directly.
  const effectiveGroups = effectiveGroupsFor(atcPosition, onlineStations || []);

  // A pure-V flight plan is always VFR; a Y/Z strip can toggle into VFR mode
  // locally (see VfrIfrToggle.jsx) - both swap the SID/STAR picker for EDDF's
  // mandatory reporting points instead.
  const isEffectiveVfr = strip.flightRules === 'V' || Boolean(strip.vfrModeActive);
  // VAPP no longer needs a separate flag (see useAuroraSocket's toggleVapp) -
  // it's derived from whatever's actually in the Aurora-synced speed label,
  // so it can never silently drift from what Aurora really has.
  const vappAssigned = /\bVAPP\b/i.test(strip.speedLabel || '');
  const restrictedNordwestbahn = isNordwestbahnRestricted(strip.aircraftType, strip.flightRules);
  // Aurora's own voice-capability field on the Traffic Position Record - see
  // TextMacroMenu.jsx's header comment for the confidence caveat.
  const isTextOnlyPilot = strip.voice === '3';
  const alreadyQueued = (standbyQueue || []).some((q) => q.callsign === strip.callsign);
  const qdmActive = (qdmPair || []).includes(strip.callsign);

  // Live GS/position from the IVAO Tracker API, preferred over Aurora's own
  // #TRPOS per the brief (both for the GS display below and, in App.jsx, the
  // QDM tool) - falls back to nothing if this callsign isn't presently
  // findable on the wider IVAO network (e.g. every mock-server test flight,
  // which only exists in the local Aurora simulator, never on the real
  // network - see README known limitations).
  const pilot = (whazzupPilots || {})[strip.callsign];

  // The operator as a controller says it ("TUI4AB" -> "TUI JET") - radiotelephony
  // callsign from the ICAO designator, remarks "CS/NAME" for the rest. The
  // rules (and why a registration like "DEABC" is not decoded) live in
  // utils/operator.js.
  const airlineName = decodeOperator(strip.callsign, airlines, strip.remarks);
  const squawkAssigned = Boolean(strip.ssrLabel);

  function patch(fields) {
    actions.patchLocal(strip.callsign, fields);
  }

  // Runs `action` - the clearance itself - right away, or only after the guard
  // dialog was confirmed: when this clearance has the squawk warning switched
  // on and the aircraft squawks another code than assigned, and/or a
  // confirmation switched on. The fresh #TRPOS requested for the squawk case
  // settles a code the position sweep read a while ago - the dialog reads the
  // live strip and flips to "jetzt korrekt" if the pilot has just fixed it.
  function guard(kind, action, { continueLabel, confirmText } = {}) {
    const squawk = Boolean(warnings[SQUAWK_SWITCH[kind]]) && squawkMismatch(strip.ssrLabel, strip.ssrSet);
    const confirm = Boolean(warnings[CONFIRM_SWITCH[kind]]);
    if (!squawk && !confirm) {
      action();
      return;
    }
    if (squawk) actions.refreshPosition(strip.callsign);
    setPendingGuard({ squawk, confirmText: confirm ? confirmText : undefined, continueLabel, action });
  }

  function handleStepClick(key, nextValue) {
    if (key === 'pushback' && nextValue) {
      guard('push', () => setShowPushback(true), { continueLabel: t('APPROVE PUSH') });
      return;
    }
    if (key === 'taxi' && nextValue) {
      guard('taxi', () => patch({ taxi: true }), { continueLabel: t('APPROVE TAXI') });
      return;
    }
    // A second tap on a granted TAXI no longer takes it back at once: it opens the intersection
    // picker, whose TAXI ZURÜCK does that (and clears the intersection with it).
    if (key === 'taxi' && !nextValue) {
      setShowTaxiPicker(true);
      return;
    }
    patch({ [key]: nextValue });
  }

  // The LINEUP/TO button's next stage (utils/runwayStage.js): granting either
  // one is guarded, stepping back to "none" is not.
  function handleRunwayStep(fields) {
    if (fields.takeoff) {
      guard('takeoff', () => patch(fields), {
        continueLabel: t('GRANT TAKE-OFF'),
        confirmText: t('Grant take-off clearance to {callsign}?', { callsign: strip.callsign }),
      });
    } else if (fields.lineup) {
      guard('lineup', () => patch(fields), { continueLabel: t('APPROVE LINEUP') });
    } else {
      patch(fields);
    }
  }

  // '' = taxi stays granted, without an intersection. Synced to every iPad like the other fields.
  function handleTaxiIntersection(intersection) {
    patch({ taxi: true, taxiIntersection: intersection });
    setShowTaxiPicker(false);
  }

  function handleTaxiWithdraw() {
    patch({ taxi: false, taxiIntersection: '' });
    setShowTaxiPicker(false);
  }

  // Exclusive: either a Brake Away Area or a facing, never both - see
  // PushbackPicker's single combined dropdown.
  function handlePushbackComplete(detail) {
    patch({ pushback: true, pushbackDetail: detail });
    setShowPushback(false);
  }

  // Deliberately independent from the "IFR CLR" ground-status step: a
  // controller routinely prepares the SID/label minutes before actually
  // issuing the clearance over the radio, so picking a SID here must only
  // ever touch the waypoint/label - never the clearance status itself. That
  // status only ever changes via an explicit tap on the IFR CLR button
  // (GroundStatusRow -> handleStepClick, unchanged).
  //
  // Initial Climb Automation: a SID pick (departure only) also sets the
  // altitude field straight to that SID's own chart Initial Climb - the
  // picker hands it over as `initialClimb`, read off the SID cell's colour
  // in the chart (white 4000ft / blue 5000ft / yellow FL070), so it is
  // per SID, not per runway. Same #LBALT call the FlightLevelPicker itself
  // uses; a SID whose cell colour couldn't be matched (null) leaves the
  // altitude alone rather than guessing.
  //
  // A SID also belongs to a runway (the chart column it came from: the
  // Centerbahn for a cell valid on two columns, or the runway the strip was
  // cleared for, or 18) - the strip's runway field follows the pick, so the
  // controller does not enter it a second time.
  //
  // VFR reporting point pick (isEffectiveVfr - SidStarPicker only ever
  // offers VFR_REPORTING_POINTS in that mode, for either direction, so this
  // check alone is enough to tell "a VFR point was just picked" apart from a
  // SID/STAR string) forces the cleared altitude to the control zone's fixed
  // 1500ft ceiling instead - a VFR point has no per-runway climb value the
  // way a SID does (and no runway).
  function handleSidStarSelect(procedure, initialClimb, runway) {
    actions.setWaypoint(strip.callsign, procedure);
    if (isEffectiveVfr) {
      // an airport profile may leave the VFR ceiling open (vfr.clearedAltitude null): then only the point is set
      if (VFR_CLEARED_ALTITUDE_FT != null) actions.setAltitude(strip.callsign, VFR_CLEARED_ALTITUDE_FT);
    } else if (isDeparture) {
      if (initialClimb != null) actions.setAltitude(strip.callsign, initialClimb);
      if (runway && runway !== strip.runway) patch({ runway });
    }
  }

  // Missed Approach / Go-Around (inbound only - see the button's own
  // conditional render below): altitude/waypoint are the tool's normal
  // #LBALT/#LBWP channels, same as every other assignment here. The sector
  // notification reuses the existing Notify-Adjacent-Sectors backend path
  // (emergency:notifyAdjacent) with a single resolved target instead of a
  // controller-picked list - resolveGoAroundTarget does the "online?"
  // checking against this tool's own live neighborAtc cache client-side, and
  // the backend handler itself only ever sends to a station it independently
  // still believes is online (see server.js), so a stale/wrong client-side
  // pick fails safe (silently drops) rather than reaching someone offline.
  function handleGoAround() {
    patch({ missedApproach: true, approachCleared: false }); // the approach clearance is void
    if (GO_AROUND_ALTITUDE_FT != null) actions.setAltitude(strip.callsign, GO_AROUND_ALTITUDE_FT);
    const runway = goAroundRunway(strip);
    const waypoint = goAroundWaypointForRunway(runway);
    if (waypoint) actions.setWaypoint(strip.callsign, waypoint);
    const target = resolveGoAroundTarget(runway, neighborAtc, ownCallsign);
    if (target) actions.notifyAdjacent(strip.callsign, `${strip.callsign} going around`, [target]);
  }

  // Clean-Screen-Prinzip: a strip handed off - inbound or outbound - has left
  // this controller's hands: the server archives it right away (it does not
  // wait for Aurora's #TRTR response) and brings it back if Aurora refuses the
  // hand-off (server.js strip:transfer; the archive used to be patched here and
  // raced the position updates). It returns by itself when it is handed back,
  // and is always recoverable from the Global Fallback List (ARCHIVED tag /
  // restore button).
  function handleTransfer(station, freq) {
    actions.transfer(strip.callsign, station);
    patch({ nextStationFreq: freq });
  }

  function handleEmergencyClick() {
    if (!strip.emergency) patch({ emergency: true });
    // Opening the box is the acknowledgement on THIS device (the repeating
    // emergency tone and the banner stop here - see App.jsx).
    actions.ackEmergency?.(strip.callsign);
    setShowEmergency(true);
  }

  const accentClass = stripAccentClass({
    emergency: !!strip.emergency,
    queued: alreadyQueued,
    inbound: direction === 'inbound',
    // Now that ownCallsign (#CONN) resolves "assumed by ME" precisely (see
    // isMine above, which already fails open to true when ownCallsign is
    // unknown), the blue "needs attention" accent below follows that
    // instead of the old any-assumption approximation - a strip someone
    // ELSE has already assumed doesn't need MY attention the same way.
    assumed: !!strip.assumedStation && isMine,
    muted,
  });

  return (
    <div className={cn('flex flex-col bg-radar-panel', accentClass)}>
      {/* Always-visible action header: Emergency is deliberately "prominent
          per strip", not tucked into the collapsible content below. */}
      <div className="flex flex-nowrap items-center gap-1.5 whitespace-nowrap border-b border-radar-line bg-radar-inset px-1.5 py-1">
        <EmergencyButton active={!!strip.emergency} onClick={handleEmergencyClick} />
        {!isDeparture && <GoAroundButton onClick={handleGoAround} />}
        <VfrIfrToggle strip={strip} onPatch={patch} />
        <div className="ml-auto flex flex-shrink-0 items-center gap-1">
          {/* Only offered once a squawk is actually assigned - a strip still
              being worked (no squawk yet) shouldn't be collapsible, since
              that's exactly when its controls are needed most. */}
          {squawkAssigned && (
            <button
              className="flex h-6 w-6 flex-shrink-0 items-center justify-center border border-radar-line text-xs text-neutral-400 active:bg-radar-hover"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? t('Expand the strip') : t('Collapse the strip (save space)')}
            >
              {collapsed ? '▾' : '▴'}
            </button>
          )}
          {/* Komplettes Entfernen aus der aktiven Ansicht - dieselbe
              archived-Markierung, die ein abgegebener oder released Streifen
              schon automatisch bekommt (siehe handleTransfer), hier aber
              manuell für jeden Streifen. Nichts geht verloren:
              archivierte Streifen bleiben über die Globale Liste erreichbar
              und dort per REAKTIVIEREN-Button zurückholbar. */}
          <button
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center border border-radar-line text-xs text-neutral-500 active:bg-red-950 active:text-red-300"
            onClick={() => patch({ archived: true })}
            title={t('Remove the strip from the view (stays available in the global list)')}
          >
            ✕
          </button>
        </div>
      </div>

      {collapsed ? (
        <button
          className="flex h-9 flex-nowrap items-center gap-3 overflow-hidden whitespace-nowrap px-2 py-1 text-left active:bg-radar-hover"
          onClick={() => setCollapsed(false)}
        >
          <span className="flex-shrink-0 font-mono text-sm font-bold text-radar-cyan">{strip.callsign}</span>
          <span className="flex-shrink-0 font-mono text-xs font-bold text-radar-amber">
            {formatFL(strip.altitudeLabel) ?? '---'}
          </span>
          <span className="flex-shrink-0 font-mono text-xs font-bold text-neutral-200">
            {strip.speedLabel || '---'}
          </span>
          <span className="flex-shrink-0 truncate font-mono text-xs font-bold text-neutral-200">
            {strip.waypointLabel || '---'}
          </span>
        </button>
      ) : (
        <>
          {/* Row 1: identity - callsign (prominent), type, WTC, squawk. One
              tight nowrap line; everything else lives in the flex-wrap zones
              below so the strip never needs horizontal scroll no matter how
              many operational controls it ends up showing (a strip that
              needs more room grows taller, wrapping to another line, instead
              of wider - see the old rigid-grid+scroll design this replaced,
              rejected after real iPad split-view testing made clear a strip
              wide enough to need scrolling is unacceptable for ATC work). */}
          <div className="flex flex-nowrap items-center gap-1.5 overflow-hidden whitespace-nowrap border-b border-radar-line px-1.5 py-1">
            <span className="flex-shrink-0 font-mono text-sm font-bold tracking-wide text-radar-cyan">
              {strip.callsign}
            </span>
            {strip.archived && (
              <span
                className="flex-shrink-0 border border-neutral-700 px-1 py-0.5 font-mono text-[9px] font-bold tracking-widest text-neutral-500"
                title={t('Already handed over - only visible in the global list now')}
              >
                ARCHIVED
              </span>
            )}
            {strip.missedApproach && (
              <span
                className="flex-shrink-0 border border-red-500 bg-red-950/60 px-1 py-0.5 font-mono text-[9px] font-bold tracking-widest text-red-400"
                title={t('Go-around/missed approach reported')}
              >
                MISSED APPROACH
              </span>
            )}
            <span
              className="min-w-0 flex-shrink truncate font-mono text-[11px] text-neutral-500"
              title={strip.aircraftType}
            >
              {airlineName ? `${airlineName} · ${strip.aircraftType || '—'}` : strip.aircraftType || '—'}
            </span>
            <WtcBadge value={strip.wakeTurbulence} />
            <SquawkButton
              value={strip.ssrLabel}
              liveValue={strip.ssrSet}
              onRequest={() => actions.requestSquawk(strip.callsign)}
            />
          </div>

          {/* Row 2: everything an ATC actually assigns/tracks - altitude,
              speed, heading, waypoint, runway/approach, gate (outbound: not
              shown at all here any more). Flex-wrap with small gaps/heights
              (see the shrunk field components) instead of stacked labels
              above each control, to keep this zone as short as possible per
              the compactness brief. Locked (grayed + non-interactive) until
              this controller has actually assumed the strip - see isMine
              above; ASSUME itself lives outside this wrapper (Row 3) since
              that's precisely the one action that must stay reachable to
              make a strip "mine" in the first place. */}
          <StripAssignmentRow
            strip={strip}
            isDeparture={isDeparture}
            isMine={isMine}
            pilot={pilot}
            vappAssigned={vappAssigned}
            waypoints={waypoints}
            qdmActive={qdmActive}
            onQdmToggle={onQdmToggle}
            atcPosition={atcPosition}
            effectiveGroups={effectiveGroups}
            runwayConfig={runwayConfig}
            restrictedNordwestbahn={restrictedNordwestbahn}
            lvpActive={lvpActive}
            isEffectiveVfr={isEffectiveVfr}
            actions={actions}
            patch={patch}
            handleStepClick={handleStepClick}
            onRunwayStep={handleRunwayStep}
            guard={guard}
            showGate={showGate}
            onShowSidStar={setShowSidStar}
          />

          {/* Row 3: handoff/comms/misc - same flex-wrap treatment, wraps
              independently of Row 2 rather than forcing either row wider.
              HandoffControls/LocateButton/FlightPlanOverlay/VfrLanguageToggle/
              the archived-restore button stay OUTSIDE the lock below - ASSUME
              is exactly the one action that must stay reachable to make a
              strip "mine" in the first place, Locate/Flight-Plan are
              read-only-ish, and VfrLanguageToggle/REAKTIVIEREN are purely
              local notes, never sent to Aurora. */}
          <StripHandoffRow
            strip={strip}
            isMine={isMine}
            isEffectiveVfr={isEffectiveVfr}
            isTextOnlyPilot={isTextOnlyPilot}
            alreadyQueued={alreadyQueued}
            baylist={baylist}
            effectiveGroups={effectiveGroups}
            neighborAtc={neighborAtc}
            visibleStations={visibleStations}
            ownCallsign={ownCallsign}
            actions={actions}
            patch={patch}
            handleTransfer={handleTransfer}
          />
        </>
      )}

      {showSidStar && (
        <SidStarPicker
          route={strip.route}
          isDeparture={isDeparture}
          runwayConfig={runwayConfig}
          clearedRunway={strip.runway}
          sidTable={sidTable}
          vfrMode={isEffectiveVfr}
          aircraftType={strip.aircraftType}
          wakeTurbulence={strip.wakeTurbulence}
          avoidRwy18={avoidRwy18}
          onSelect={handleSidStarSelect}
          onClose={() => setShowSidStar(false)}
        />
      )}

      {pendingGuard && (
        <ClearanceGuardModal
          callsign={strip.callsign}
          squawk={pendingGuard.squawk}
          assigned={strip.ssrLabel}
          live={strip.ssrSet}
          confirmText={pendingGuard.confirmText}
          continueLabel={pendingGuard.continueLabel}
          onContinue={() => {
            const { action } = pendingGuard;
            setPendingGuard(null);
            action();
          }}
          onClose={() => setPendingGuard(null)}
        />
      )}

      {showPushback && <PushbackPicker onComplete={handlePushbackComplete} onClose={() => setShowPushback(false)} />}
      {showTaxiPicker && (
        <TaxiIntersectionPicker
          current={strip.taxiIntersection}
          onSet={handleTaxiIntersection}
          onWithdraw={handleTaxiWithdraw}
          onClose={() => setShowTaxiPicker(false)}
        />
      )}

      {showEmergency && (
        <EmergencyModal
          strip={strip}
          onPatch={patch}
          onNotifyAdjacent={(text) =>
            actions.notifyAdjacent(
              strip.callsign,
              text,
              (neighborAtc || []).filter((s) => visibleStations.has(s.station)).map((s) => s.station)
            )
          }
          onClose={() => setShowEmergency(false)}
        />
      )}
    </div>
  );
}

export default memo(FlightStrip);
