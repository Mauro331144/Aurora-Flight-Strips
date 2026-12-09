import { t } from '../../i18n/index.js';

// ownCallsign (Aurora's #CONN, see AuroraSyncService.getOwnCallsign) lets
// this now tell "assumed by me" apart from "assumed by someone else" - it
// used to treat both the same (any non-empty assumedStation showed as an
// active-looking "REL {station}", implying "you own this, tap to release"
// even when you didn't) since own-station identity wasn't reliably
// available at all. Still lets Aurora itself be the final authority on
// whether an assume/release actually succeeds - this only changes what the
// button LOOKS like, never blocks the tap client-side (a controller taking
// over a stuck/abandoned strip from another station is a real, legitimate
// workflow this must not get in the way of).
export default function HandoffControls({ assumedStation, ownCallsign, onAssume, onRelease }) {
  const isAssumed = Boolean(assumedStation);
  const isMine = isAssumed && ownCallsign && assumedStation === ownCallsign;

  if (isAssumed && !isMine) {
    return (
      <button
        className="h-8 rounded-none border border-neutral-700 bg-radar-inset px-2 font-mono text-xs font-bold tracking-wide text-neutral-500 active:bg-radar-hover"
        onClick={onAssume}
        title={t('With {station} - tap to take over', { station: assumedStation })}
      >
        {t('WITH {station}', { station: assumedStation })}
      </button>
    );
  }

  return (
    <button
      className={`h-8 rounded-none border px-2 font-mono text-xs font-bold tracking-wide ${
        isMine
          ? 'border-radar-amber text-radar-amber active:bg-radar-amber/10'
          : 'border-radar-cyan text-radar-cyan active:bg-radar-cyan/10'
      }`}
      onClick={() => (isMine ? onRelease() : onAssume())}
      title={isMine ? `Assigned to ${assumedStation} - tap to release` : 'Assume traffic'}
    >
      {isMine ? `REL ${assumedStation}` : 'ASSUME'}
    </button>
  );
}
