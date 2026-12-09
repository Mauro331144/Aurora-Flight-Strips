
import { t } from '../i18n/index.js';
// One tap per unacknowledged emergency (settings: Wiederholen bis quittiert for
// the emergency tone) - acknowledging stops the repeats on THIS device only.
// Shown regardless of which board columns are visible. Opening the strip's own
// emergency box acknowledges too (FlightStrip.handleEmergencyClick).
export default function EmergencyBanner({ callsigns, onAck }) {
  if (callsigns.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-red-700 bg-red-950/70 px-6 py-2" role="alert">
      <span className="animate-pulse font-mono text-xs font-bold tracking-widest text-red-300">{t('⚠ EMERGENCY')}</span>
      {callsigns.map((callsign) => (
        <button
          key={callsign}
          onClick={() => onAck(callsign)}
          className="h-8 border border-red-500 bg-red-900/60 px-3 font-mono text-xs font-bold tracking-wide text-red-100 active:bg-red-800"
          title={t('Acknowledge - the repeat tone for this emergency stops')}
        >
          {callsign} {t('· ACKNOWLEDGE')}
        </button>
      ))}
    </div>
  );
}
