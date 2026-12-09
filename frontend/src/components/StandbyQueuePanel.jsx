
import { t } from '../i18n/index.js';
import { reasonLabel } from './fields/StandbyButton.jsx';

// A manual, always-visible third area (per the brief) - not a real duplicate
// strip record (Aurora strips are keyed by callsign in StripStore, so a
// literal second copy isn't representable), just a shared {callsign, reason}
// tag looked back up against the live strip data. Deliberately compact
// (chips, not full FlightStrip cards): the aircraft's real, fully
// interactive strip is still sitting in its Inbound/Outbound column - this
// is a glance-view of "why is this one waiting", not a second control surface.
export default function StandbyQueuePanel({ strips, standbyQueue, onRemove }) {
  const byCallsign = new Map(strips.map((s) => [s.callsign, s]));

  return (
    <section>
      <h2 className="mb-2 font-mono text-sm font-bold tracking-widest text-neutral-400">
        STANDBY QUEUE ({standbyQueue.length})
      </h2>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {standbyQueue.length === 0 && (
          <div className="border border-dashed border-radar-line px-4 py-3 font-mono text-xs text-neutral-600">
            {t('No flights in the queue.')}
          </div>
        )}
        {standbyQueue.map((entry) => {
          const strip = byCallsign.get(entry.callsign);
          return (
            <div
              key={entry.callsign}
              className="flex min-w-[180px] flex-shrink-0 flex-col gap-1 border border-radar-line bg-radar-panel px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-radar-cyan">{entry.callsign}</span>
                <button
                  className="h-6 w-6 flex-shrink-0 border border-radar-line font-mono text-xs text-neutral-400 active:bg-radar-hover"
                  onClick={() => onRemove(entry.callsign)}
                  title={t('Remove from the queue')}
                >
                  ✕
                </button>
              </div>
              <span className="truncate font-mono text-[11px] text-neutral-500">
                {strip ? `${strip.departure || '----'} → ${strip.arrival || '----'}` : t('(strip no longer active)')}
              </span>
              <span className="w-fit border border-radar-amber bg-radar-amber/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-radar-amber">
                {reasonLabel(entry.reason)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
