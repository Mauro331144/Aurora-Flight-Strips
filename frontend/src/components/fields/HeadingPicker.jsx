import { useState } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../../i18n/index.js';
const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Aurora has no dedicated heading command - per its own Advanced Functions
// docs, assigning a heading from the QDM tool writes it into the same route/
// waypoint label as "Hnnn" (e.g. "H065"). This picker just builds that string
// and hands it to the existing setWaypoint (#LBWP) action - no new backend
// command needed, this is the exact same mechanism Aurora itself uses. The
// PRESENT HEADING shortcut writes the plain label "PH" the same way.
export default function HeadingPicker({ onChange }) {
  const [open, setOpen] = useState(false);
  const [digits, setDigits] = useState('');

  const heading = digits.length === 3 ? parseInt(digits, 10) : null;
  const valid = heading !== null && heading >= 1 && heading <= 360;

  function press(d) {
    setDigits((prev) => (prev.length < 3 ? prev + d : prev));
  }

  function backspace() {
    setDigits((prev) => prev.slice(0, -1));
  }

  function commit() {
    if (!valid) return;
    onChange(`H${String(heading).padStart(3, '0')}`);
    setDigits('');
    setOpen(false);
  }

  function presentHeading() {
    onChange('PH');
    setDigits('');
    setOpen(false);
  }

  return (
    <>
      <button
        className="h-7 w-9 flex-shrink-0 rounded-none border border-radar-line bg-radar-inset font-mono text-[10px] font-bold text-radar-cyan active:bg-radar-cyan/10"
        onClick={() => setOpen(true)}
        title={t('Assign a heading (as Hxxx) or present heading (PH) through the waypoint field')}
      >
        HDG
      </button>
      {/* Portalled to <body>: each strip row is wrapped (see
          InboundOutboundBoard's drag handle) in an opacity-60 div, and
          opacity<1 creates a new stacking context - without the portal this
          fixed z-50 popover gets trapped inside that per-strip context, so
          any strip rendered later in the list paints over it. */}
      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onPointerDown={() => {
            setDigits('');
            setOpen(false);
          }}
        >
          <div
            className="w-64 rounded-none border border-radar-line bg-radar-panel p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-3 text-center font-mono text-2xl font-bold tabular-nums text-radar-amber">
              H{digits}
              <span className="text-neutral-700">{'-'.repeat(3 - digits.length)}</span>
            </div>
            <button
              className="mb-3 h-10 w-full rounded-none border border-radar-cyan font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
              onClick={presentHeading}
              title={t('Keep the current heading - writes PH into the waypoint field')}
            >
              PRESENT HEADING · PH
            </button>
            <div className="grid grid-cols-3 gap-1.5">
              {PAD_KEYS.map((d) => (
                <button
                  key={d}
                  className="h-12 rounded-none border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
                  onClick={() => press(d)}
                >
                  {d}
                </button>
              ))}
              <button
                className="h-12 rounded-none border border-radar-line font-mono text-sm font-bold text-neutral-400 active:bg-radar-line"
                onClick={backspace}
              >
                ⌫
              </button>
              <button
                className="h-12 rounded-none border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
                onClick={() => press('0')}
              >
                0
              </button>
              <button
                className={`h-12 rounded-none border font-mono text-sm font-bold ${
                  valid
                    ? 'border-radar-amber bg-radar-amber-solid text-black active:opacity-80'
                    : 'border-neutral-800 text-neutral-700'
                }`}
                disabled={!valid}
                onClick={commit}
              >
                OK
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
