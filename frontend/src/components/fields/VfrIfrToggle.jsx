import { nowUtcHHMM } from '../../utils/time.js';

import { t } from '../../i18n/index.js';
// Y/Z flight-rule strips can toggle between IFR and VFR mode (swaps the
// SID/STAR picker for EDDF's mandatory VFR reporting points - see
// SidStarPicker's vfrMode prop). A pure-V flight plan has no toggle at all;
// it's simply always in VFR mode (see FlightStrip.jsx's isEffectiveVfr).
//
// Y (IFR flight plan, cancelled in the air) additionally stamps the current
// UTC time the *first* time it's switched to VFR - "IFR CANC HH:MMZ" - kept
// in vfrModeActive/ifrCancTimestamp, both plain patchLocal fields. This is
// exactly the kind of local timestamp the brief says must never reach
// Aurora, so it rides the same local-only channel as ground-status/pushback.
export default function VfrIfrToggle({ strip, onPatch }) {
  const canToggle = strip.flightRules === 'Y' || strip.flightRules === 'Z';
  if (!canToggle && !strip.ifrCancTimestamp) return null;

  function toggle() {
    const next = !strip.vfrModeActive;
    const patch = { vfrModeActive: next };
    if (next && strip.flightRules === 'Y' && !strip.ifrCancTimestamp) {
      patch.ifrCancTimestamp = nowUtcHHMM();
    }
    onPatch(patch);
  }

  return (
    <div className="flex items-center gap-1.5">
      {canToggle && (
        <button
          onClick={toggle}
          className={`h-8 border px-2 font-mono text-[11px] font-bold tracking-wide ${
            strip.vfrModeActive
              ? 'border-radar-green bg-radar-green/20 text-radar-green'
              : 'border-radar-cyan text-radar-cyan active:bg-radar-cyan/10'
          }`}
          title={t('Switch the IFR/VFR mode - this tool only, not synchronised with Aurora')}
        >
          {strip.vfrModeActive ? 'VFR MODE' : 'IFR MODE'}
        </button>
      )}
      {strip.ifrCancTimestamp && (
        <span
          className="border border-radar-amber bg-radar-amber/10 px-2 py-1 font-mono text-[11px] font-bold text-radar-amber"
          title={t('Local - not sent to Aurora')}
        >
          IFR CANC {strip.ifrCancTimestamp}Z
        </span>
      )}
    </div>
  );
}
