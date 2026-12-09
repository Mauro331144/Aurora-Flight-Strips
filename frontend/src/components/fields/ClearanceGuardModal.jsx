import { createPortal } from 'react-dom';
import { squawkMismatch } from '../../utils/squawk.js';

import { t } from '../../i18n/index.js';
// The safety dialog in front of a clearance (settings menu, tab WARNUNGEN &
// TON): PUSH / TAXI / LINEUP / TO while the aircraft squawks something else
// than the code it was assigned (`squawk`), and/or a plain "really?" before
// TO and CLRD APP (`confirmText`) - both in ONE box, so a clearance never costs
// two dialogs. Reads the live strip values, so the fresh #TRPOS that
// FlightStrip requests on opening can still settle the squawk ("now correct")
// while the box is up. Never blocks: the continue button carries on exactly
// as the plain tap would have, ABBRECHEN leaves the strip as it was.
export default function ClearanceGuardModal({ callsign, squawk, assigned, live, confirmText, continueLabel, onContinue, onClose }) {
  const mismatch = squawk && squawkMismatch(assigned, live);
  const code = (v) => (v ? String(v).padStart(4, '0') : '----');
  const tone = mismatch ? 'orange' : squawk && !confirmText ? 'green' : 'cyan';
  const border = { orange: 'border-orange-500', green: 'border-radar-green', cyan: 'border-radar-cyan' }[tone];
  const heading = { orange: 'text-orange-400', green: 'text-radar-green', cyan: 'text-radar-cyan' }[tone];

  // Portalled to <body> like every other strip popover (the strip rows are
  // wrapped in opacity<1 divs, which would trap a fixed popover).
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70" onPointerDown={onClose}>
      <div className={`w-80 border-2 bg-radar-panel p-4 ${border}`} onPointerDown={(e) => e.stopPropagation()}>
        <div className={`mb-3 font-mono text-sm font-bold tracking-widest ${heading}`}>
          {mismatch ? t('⚠ SQUAWK DIFFERS') : squawk && !confirmText ? t('✓ SQUAWK NOW CORRECT') : t('CONFIRM')} · {callsign}
        </div>
        {squawk && (
          <div className="mb-4 grid grid-cols-2 gap-2 text-center font-mono">
            <div className="border border-radar-line bg-radar-inset py-2">
              <div className="text-[10px] font-bold tracking-widest text-neutral-500">{t('ASSIGNED')}</div>
              <div className="text-2xl font-bold tabular-nums text-radar-amber">{code(assigned)}</div>
            </div>
            <div className={`border bg-radar-inset py-2 ${mismatch ? 'border-orange-500' : 'border-radar-line'}`}>
              <div className="text-[10px] font-bold tracking-widest text-neutral-500">{t('CURRENTLY SET')}</div>
              <div className={`text-2xl font-bold tabular-nums ${mismatch ? 'text-orange-400' : 'text-radar-green'}`}>{code(live)}</div>
            </div>
          </div>
        )}
        {confirmText && <p className="mb-4 font-mono text-sm text-neutral-200">{confirmText}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button
            className="h-10 border border-radar-line font-mono text-xs font-bold tracking-wide text-neutral-300 active:bg-radar-line"
            onClick={onClose}
          >
            {t('CANCEL')}
          </button>
          <button
            className="h-10 border border-radar-green bg-radar-green/10 font-mono text-xs font-bold tracking-wide text-radar-green active:bg-radar-green/20"
            onClick={onContinue}
          >
            {continueLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
