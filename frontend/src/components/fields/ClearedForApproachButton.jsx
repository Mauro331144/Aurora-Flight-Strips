import { useState } from 'react';
import FlatDropdown from './FlatDropdown.jsx';
import { APPROACH_TYPES, generateApproachString, runwaysForConfig } from '../../constants/eddfProcedures.js';
import { t } from '../../i18n/index.js';

// Inbound-only compound action: sets Altitude to Aurora's documented APP
// code (-1) and writes the approach type + runway into the Waypoint field
// as one string (e.g. "ILSY25R"). Smart about what it still needs to ask:
// if the strip's own Runway and Approach-type fields are already both
// filled in, it applies that combination immediately with no popup at all;
// otherwise it only asks for whichever of the two is still missing.
//
// active = strip.approachCleared: shown in the normal green once the clearance
// has actually been issued (onClear fired - not merely when a popup opened),
// back to the greyed-out resting look when CLR LBL or GO AROUND ends it
// (server.js's clearLabel handler / FlightStrip's handleGoAround reset the
// flag).
export default function ClearedForApproachButton({ runway, approach, runwayConfig, active, onClear }) {
  const [step, setStep] = useState(null); // null | 'type' | 'runway'
  const [pendingType, setPendingType] = useState(null);

  function handleClick() {
    if (runway && approach) {
      onClear(generateApproachString(approach, runway));
      return;
    }
    if (approach && !runway) {
      setPendingType(approach);
      setStep('runway');
      return;
    }
    setStep('type');
  }

  function handleTypeSelect(type) {
    if (runway) {
      onClear(generateApproachString(type, runway));
      setStep(null);
      return;
    }
    setPendingType(type);
    setStep('runway');
  }

  function handleRunwaySelect(selectedRunway) {
    onClear(generateApproachString(pendingType, selectedRunway));
    setStep(null);
    setPendingType(null);
  }

  return (
    <>
      {/* Green only once issued (third live-test round: deliberately NOT
          amber - HandoffControls' REL button is amber too, and a controller
          scanning strips by color alone must be able to tell "cleared for
          approach" and "released, needs re-assuming" apart at a glance).
          Issued = the same plain active look as GroundStatusRow's steps (a
          glow on top was too much); at rest it is slightly greyed out, so an
          issued clearance still stands out across a full board. */}
      <button
        className={`h-8 rounded-none border px-2 font-mono text-xs font-bold tracking-wide ${
          active
            ? 'border-radar-green bg-radar-green/20 text-radar-green'
            : 'border-radar-line text-neutral-500 active:bg-radar-hover'
        }`}
        onClick={handleClick}
        title={runway && approach ? t('Takes over {approach}/{runway} at once', { approach, runway }) : undefined}
      >
        CLRD APP
      </button>
      {step === 'type' && (
        <FlatDropdown
          options={APPROACH_TYPES}
          activeValue={null}
          onSelect={handleTypeSelect}
          onClose={() => setStep(null)}
        />
      )}
      {step === 'runway' && (
        <FlatDropdown
          options={runwaysForConfig(runwayConfig)}
          activeValue={null}
          onSelect={handleRunwaySelect}
          onClose={() => setStep(null)}
        />
      )}
    </>
  );
}
