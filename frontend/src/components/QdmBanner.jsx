
import { t } from '../i18n/index.js';

function formatBearing(deg) {
  return `${Math.round(deg).toString().padStart(3, '0')}°`;
}

// Floating live readout - App.jsx recomputes `result` from live strip
// positions on every render (see its qdmResult useMemo), so this just
// re-renders with fresh numbers automatically as Aurora position updates
// arrive; no separate polling/timer needed here. Clicking anywhere on the
// banner is the one explicit "kill switch" the brief asks for - it ends
// tracking, hides this banner, and drops both strips' anchor buttons back
// to inactive (all via App.jsx clearing qdmPair, which both QdmButtons and
// this banner are driven from).
export default function QdmBanner({ result, onReset }) {
  if (!result) return null;

  return (
    // top-[calc(var(--top-inset)+1rem)], not top-2: this is `fixed`, which
    // positions against the viewport regardless of any padding on an ancestor
    // (App.jsx's root div's own top spacing does nothing for a fixed
    // descendant - only a transform/filter/perspective on an ancestor would
    // change that, and there isn't one here) - in iOS standalone/PWA mode this
    // rendered straight under the status bar/notch without its own offset.
    // --top-inset (styles/index.css) = safe area or the iPad status bar.
    <div className="pointer-events-none fixed left-1/2 top-[calc(var(--top-inset)+1rem)] z-40 -translate-x-1/2">
      <button
        onClick={onReset}
        className="pointer-events-auto flex items-center gap-2 border-2 border-radar-amber bg-radar-field px-4 py-2 font-mono text-sm font-bold tracking-wide text-radar-amber active:bg-radar-amber/10"
        title={t('Tap to end')}
      >
        <span aria-hidden="true">⚓</span>
        <span>
          {result.callsignA} ↔ {result.callsignB}: {result.distanceNm.toFixed(1)} NM | {formatBearing(result.magneticBearingDeg)}
        </span>
        <span className="text-neutral-500">✕</span>
      </button>
    </div>
  );
}
