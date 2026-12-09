import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetting } from '../../settings/store.js';

import { t } from '../../i18n/index.js';
// CPDLC-style quick phrases, sent either as an Aurora private message
// (#MSGPM, the default) or - when this strip's pilot is text-only (Aurora's
// native "voice" field on the Traffic Position Record reporting '3', the
// same V/R/T capability convention IVAO's own clients use; not independently
// confirmed against a live Aurora instance, see README) - over the primary
// frequency (#MSGFR) instead, per the brief: /T pilots get instructions
// relayed on-frequency rather than through a private tab. FlightStrip.jsx
// picks which handler to pass in as onSend; this component only changes its
// own labeling for the two modes.
export default function TextMacroMenu({ onSend, primaryFreq }) {
  // The phrases are the controller's own list (settings menu, tab SCHNELLWAHL;
  // constants/textMacros.js holds the defaults).
  const macros = useSetting((s) => s.quick.macros);
  const [open, setOpen] = useState(false);

  function handleSelect(text) {
    onSend(text);
    setOpen(false);
  }

  return (
    <>
      <button
        className={`flex h-8 w-8 items-center justify-center rounded-none border ${
          primaryFreq ? 'border-radar-green text-radar-green active:bg-radar-green/10' : 'border-radar-line text-radar-amber active:bg-radar-amber/10'
        }`}
        onClick={() => setOpen(true)}
        title={primaryFreq ? t('Send the standard instruction on the primary frequency (/T)') : t('Send the standard instruction')}
        aria-label={primaryFreq ? t('Send the standard instruction on the primary frequency') : t('Send the standard instruction')}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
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
            className="max-h-[70vh] w-72 overflow-y-auto rounded-none border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
              {primaryFreq ? t('SEND ON PRIMARY FREQUENCY (/T)') : t('SEND STANDARD INSTRUCTION')}
            </div>
            {macros.length === 0 && (
              <div className="px-3 py-3 font-mono text-xs text-neutral-500">
                {t('No standard instructions - create them in the ⚙ menu under QUICK SELECT.')}
              </div>
            )}
            {macros.map((text) => (
              <button
                key={text}
                className="block w-full border-b border-radar-line px-3 py-3 text-left font-mono text-sm text-neutral-200 last:border-b-0 active:bg-radar-line"
                onClick={() => handleSelect(text)}
              >
                {text}
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
