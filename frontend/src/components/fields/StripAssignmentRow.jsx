import FlightLevelPicker from './FlightLevelPicker.jsx';
import SpeedPicker from './SpeedPicker.jsx';
import WaypointInput from './WaypointInput.jsx';
import HeadingPicker from './HeadingPicker.jsx';
import GroundStatusRow from './GroundStatusRow.jsx';
import LabeledSelect from './LabeledSelect.jsx';
import ClearedForApproachButton from './ClearedForApproachButton.jsx';
import CrossingPointControl from './CrossingPointControl.jsx';
import GateField from './GateField.jsx';
import QdmButton from './QdmButton.jsx';
import AirportCodeTooltip from './AirportCodeTooltip.jsx';
import { liveValue } from '../../utils/live.js';
import { isAirborne, isOnGround } from '../../utils/airborne.js';
import { clearedAltitudeFt } from '../../utils/altitudeAlert.js';
import { useAltitudeAlert } from '../../hooks/useAltitudeAlert.js';
import {
  APPROACH_TYPES,
  runwaysForConfig,
  departureRunwaysForConfig,
  NORDWESTBAHN_RUNWAYS,
  PILOT_INTENTIONS,
} from '../../constants/eddfProcedures.js';

import { t } from '../../i18n/index.js';
// The "not mine yet" lock (pointer-events + dimming) goes on each direct child
// of the row instead of the row itself, so a child can opt out with
// `data-unlocked` - the gate field does (see GateField).
const LOCKED = '[&>*:not([data-unlocked])]:pointer-events-none [&>*:not([data-unlocked])]:opacity-40';

// Row 2 of FlightStrip: everything an ATC actually assigns/tracks - altitude,
// speed, heading, waypoint, runway/approach, gate (outbound: not shown at all
// here any more). Extracted verbatim from FlightStrip.jsx (no behavior/markup
// change) purely to keep that file under a readable size - see its own
// comments for the "why" behind each piece, unchanged here.
export default function StripAssignmentRow({
  strip,
  isDeparture,
  isMine,
  pilot,
  vappAssigned,
  waypoints,
  qdmActive,
  onQdmToggle,
  atcPosition,
  effectiveGroups,
  runwayConfig,
  restrictedNordwestbahn,
  lvpActive,
  isEffectiveVfr,
  actions,
  patch,
  handleStepClick,
  onRunwayStep,
  guard,
  showGate,
  onShowSidStar,
}) {
  const liveAltitude = liveValue(strip.altitude, pilot?.altitude);
  const liveSpeed = liveValue(strip.speed, pilot?.groundSpeed);
  // An inbound that has landed (utils/airborne.js): the approach pre-selection
  // (RWY, APP) has done its job and goes away.
  const landed = !isDeparture && isOnGround({ onGround: strip.onGround, altitude: liveAltitude, speed: liveSpeed });
  // 1000 ft before the cleared altitude the altitude field blinks yellow (five
  // times) - on strips this station has only, or every aircraft on the board
  // would blink.
  const altitudeAlert = useAltitudeAlert(clearedAltitudeFt(strip.altitudeLabel), liveAltitude, isMine);
  return (
    <div
      className={`flex flex-wrap items-center gap-1 border-b border-radar-line px-1.5 py-1 ${isMine ? '' : LOCKED}`}
    >
      {/* Kein Ziel/Route bei Inbounds (Ziel ist immer EDDF, redundant);
          kein Ursprung bei Outbounds (ebenso immer EDDF) - nur die
          jeweils informative Seite, nie die Route selbst (nur noch
          über den Flugplan-Button einsehbar). Nur der Outbound-
          Zielcode ist antippbar (Städte-Decoder) - der Brief scopet
          das explizit auf den Zielflughafen von Outbounds. */}
      {isDeparture ? (
        <AirportCodeTooltip icao={strip.arrival} lookup={actions.lookupAirport} />
      ) : (
        <span className="flex-shrink-0 font-mono text-[11px] text-neutral-400">
          {strip.departure || '----'}
        </span>
      )}

      <span className="mx-0.5 h-4 w-px flex-shrink-0 bg-radar-line" />

      <FlightLevelPicker
        value={strip.altitudeLabel}
        liveAltitude={liveAltitude}
        alertKey={altitudeAlert}
        onChange={(value) => actions.setAltitude(strip.callsign, value)}
      />
      <SpeedPicker
        value={strip.speedLabel}
        vappAssigned={vappAssigned}
        liveGroundSpeed={liveSpeed}
        onChange={(value) => actions.setSpeed(strip.callsign, value)}
        onToggleVapp={() => actions.toggleVapp(strip.callsign, strip.speedLabel)}
      />
      <HeadingPicker onChange={(value) => actions.setWaypoint(strip.callsign, value)} />
      <div className="flex flex-shrink-0 items-center gap-0.5">
        <WaypointInput
          value={strip.waypointLabel}
          suggestions={waypoints}
          onChange={(value) => actions.setWaypoint(strip.callsign, value)}
        />
        <QdmButton active={qdmActive} onClick={() => onQdmToggle(strip.callsign)} />
      </div>

      <span className="mx-0.5 h-4 w-px flex-shrink-0 bg-radar-line" />

      {isDeparture && (
        <>
          {/* Once it is off the ground (utils/airborne.js) IFR CLR ... TO are
              done with - the buttons go, whoever's seat this is. */}
          {!isAirborne(liveAltitude) && (
            <GroundStatusRow
              strip={strip}
              atcPosition={atcPosition}
              effectiveGroups={effectiveGroups}
              onStepClick={handleStepClick}
              onRunwayStep={onRunwayStep}
            />
          )}
          {/* No Gate field here per the brief - outbound shows the
              decoded destination instead (above), never the gate -
              unless the controller switched "Gate auch bei Outbound"
              on in the settings menu (an Apron seat wants the stand).
              Auto-detection from live position against the real
              EDDF-Gates.pdf stand coordinates (see server.js) runs
              and strip.gate is set/broadcast either way; shown here
              it is the same GateField as inbound, minus the random
              draw (outbound has something better than a draw). */}
          {showGate && (
            <GateField
              value={strip.gate}
              source={strip.gateSource}
              onSetManual={(gate) => actions.setGateManual(strip.callsign, gate)}
            />
          )}
          <LabeledSelect
            value={strip.runway}
            options={departureRunwaysForConfig(runwayConfig)}
            onChange={(v) => patch({ runway: v })}
          />
          <button
            className="h-7 flex-shrink-0 rounded-none border border-radar-amber px-2 font-mono text-[11px] font-bold tracking-wide text-radar-amber active:bg-radar-amber/10"
            onClick={() => onShowSidStar(true)}
            title={isEffectiveVfr ? t('Choose the VFR reporting point') : t('SID suggestion')}
          >
            {isEffectiveVfr ? 'VFR PT' : 'SID'}
          </button>
          {isEffectiveVfr && (
            <LabeledSelect
              value={strip.pilotIntention}
              options={PILOT_INTENTIONS}
              placeholder="INTENTION"
              onChange={(v) => patch({ pilotIntention: v })}
            />
          )}
        </>
      )}

      {!isDeparture && (
        <>
          {/* Gate-Zuweisung (inkl. manuellem Override) und
              Centerbahn-Querung existieren nur bei Inbounds. */}
          <GateField
            value={strip.gate}
            source={strip.gateSource}
            onDraw={() => actions.assignGate(strip.callsign)}
            onSetManual={(gate) => actions.setGateManual(strip.callsign, gate)}
          />
          <CrossingPointControl
            strip={strip}
            effectiveGroups={effectiveGroups}
            runwayConfig={runwayConfig}
            onSetPoint={(v) => patch({ crossingPoint: v, crossingStatus: null })}
            onRequest={() => patch({ crossingStatus: 'requested' })}
            onRespond={(status) => patch({ crossingStatus: status })}
            onOverride={(v) => patch({ crossingPoint: v, crossingStatus: 'approved' })}
          />
          {/* Am Boden (landed) sind RWY und APP - die Vorauswahl für CLRD APP -
              erledigt und ausgeblendet; die Werte bleiben am Streifen. */}
          {!landed && (
            <LabeledSelect
              value={strip.runway}
              options={runwaysForConfig(runwayConfig)}
              disabledOptions={restrictedNordwestbahn ? NORDWESTBAHN_RUNWAYS : undefined}
              disabledTitle={t('Runway {runways} closed: type or VFR not permitted', { runways: NORDWESTBAHN_RUNWAYS.join('/') })}
              onChange={(v) => patch({ runway: v })}
            />
          )}
          {/* Outbounds bekommen bewusst kein APP-Feld - Approach-Art betrifft nur Anflüge. */}
          {!landed && (
            <LabeledSelect
              value={strip.approach}
              options={APPROACH_TYPES}
              disabledOptions={lvpActive ? ['VIS'] : undefined}
              disabledTitle={t('VIS blocked: LVP active')}
              onChange={(v) => patch({ approach: v })}
            />
          )}
          <button
            className="h-7 flex-shrink-0 rounded-none border border-radar-amber px-2 font-mono text-[11px] font-bold tracking-wide text-radar-amber active:bg-radar-amber/10"
            onClick={() => onShowSidStar(true)}
            title={isEffectiveVfr ? t('Choose the VFR reporting point') : t('STAR suggestion')}
          >
            {isEffectiveVfr ? 'VFR PT' : 'STAR'}
          </button>
          {isEffectiveVfr && (
            <LabeledSelect
              value={strip.pilotIntention}
              options={PILOT_INTENTIONS}
              placeholder="INTENTION"
              onChange={(v) => patch({ pilotIntention: v })}
            />
          )}
          <ClearedForApproachButton
            runway={strip.runway}
            approach={strip.approach}
            runwayConfig={runwayConfig}
            active={!!strip.approachCleared}
            onClear={(approachString) =>
              guard(
                'approach',
                () => {
                  actions.setAltitude(strip.callsign, -1); // Aurora's documented APP code
                  actions.setWaypoint(strip.callsign, approachString);
                  patch({ approachCleared: true });
                },
                {
                  continueLabel: t('GRANT CLRD APP'),
                  confirmText: t('Grant approach clearance {approach} to {callsign}?', { approach: approachString, callsign: strip.callsign }),
                }
              )
            }
          />
        </>
      )}
    </div>
  );
}
