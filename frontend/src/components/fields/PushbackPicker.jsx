import { createPortal } from 'react-dom';
import { airport } from '../../airport/profile.js';

// Big, dedicated BAA1-BAA7 buttons per the brief - no "Break away area"
// label anywhere. Facing directions (North/East/South/West) were removed in
// an earlier round ("zeigt stattdessen NUR NOCH Buttons für BAA1 bis BAA7"),
// then explicitly asked back in the third live-test round, alongside the
// BAA numbers rather than instead of them - both option sets stay big,
// dedicated buttons (not a shrink back to a flat dropdown list), just in two
// visually separated groups so BAA-vs-facing stays unambiguous at a glance.
// The numbers and facings are part of the airport profile (profile.pushback; EDDF: BAA1-7 + the four
// compass directions) - an airport without break-away areas just has no BAA group.
const { baa: BAA_NUMBERS, facings: FACINGS } = airport().pushback;

export default function PushbackPicker({ onComplete, onClose }) {
  function select(detail) {
    onComplete(detail);
    onClose();
  }

  // Portalled to <body>: each strip row is wrapped (see InboundOutboundBoard's
  // drag handle) in an opacity-60 div, and opacity<1 creates a new stacking
  // context - without the portal this fixed z-50 popover gets trapped inside
  // that per-strip context, so any strip rendered later in the list paints
  // over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={onClose}>
      <div
        className="w-72 rounded-none border border-radar-line bg-radar-panel p-3"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {BAA_NUMBERS.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {BAA_NUMBERS.map((n) => (
                <button
                  key={n}
                  className="h-16 rounded-none border border-radar-line font-mono text-2xl font-bold text-neutral-100 active:bg-radar-line"
                  onClick={() => select(`BAA${n}`)}
                >
                  BAA{n}
                </button>
              ))}
            </div>

            <div className="my-2 border-t border-radar-line" />
          </>
        )}

        <div className="grid grid-cols-2 gap-2">
          {FACINGS.map((facing) => (
            <button
              key={facing}
              className="h-12 rounded-none border border-radar-line font-mono text-sm font-bold text-neutral-400 active:bg-radar-line"
              onClick={() => select(facing)}
            >
              {facing}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
