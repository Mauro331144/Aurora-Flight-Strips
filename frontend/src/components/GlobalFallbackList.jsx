import { useMemo, useState } from 'react';
import FlightStrip from './FlightStrip.jsx';
import { distanceNm, parseCoord, AIRPORT_REFERENCE_POINT } from '../utils/geo.js';
import { displayDirection } from '../utils/boardFilter.js';
import { airport } from '../airport/profile.js';
import { useSetting } from '../settings/store.js';

import { t } from '../i18n/index.js';
const HOME = airport().icao;

// Prefers the IVAO Tracker API's live position (per the brief, the
// preferred source throughout this round) and falls back to Aurora's own
// #TRPOS lat/lon if this callsign isn't currently findable on the wider
// network - same fallback pattern as FlightStrip's GS display and the QDM tool.
function liveDistanceFromEddf(strip, whazzupPilots) {
  const pilot = whazzupPilots?.[strip.callsign];
  let lat = pilot?.latitude;
  let lon = pilot?.longitude;
  if (lat == null || lon == null) {
    lat = parseCoord(strip.latitude);
    lon = parseCoord(strip.longitude);
  }
  if (lat == null || lon == null) return null;
  return distanceNm(AIRPORT_REFERENCE_POINT.lat, AIRPORT_REFERENCE_POINT.lon, lat, lon);
}

// Hidden by default (see App.jsx's toggle button) - an escape hatch, but no
// longer a literal "every strip this tool has ever heard of" dump: default
// view is EDDF-as-origin-or-destination (still bypasses the main board's own
// extra filtering, the inbound 30-minute window, which is the actual reason
// to reach for this list day-to-day) plus strips whose flight plan is still
// incomplete (departure or arrival empty) - a flight to Frankfurt whose pilot
// files late must not need the radius list to be found. The "Show Traffic
// within N NM" toggle replaces that flight-plan filter entirely with a pure
// position-radius one (N = settings board.radiusNm: 50/100/200), for genuinely
// unrelated overflights a controller wants situational awareness of
// regardless of where they're going. Every strip the board doesn't show gets a
// REAKTIVIEREN button (see StripHandoffRow) that puts it onto the board.
export default function GlobalFallbackList({ strips, ...stripProps }) {
  const [showRadius, setShowRadius] = useState(false);
  const radiusNm = useSetting((s) => s.board.radiusNm);
  const whazzupPilots = stripProps.whazzupPilots;

  const filtered = useMemo(() => {
    if (showRadius) {
      return strips.filter((s) => {
        const d = liveDistanceFromEddf(s, whazzupPilots);
        return d !== null && d <= radiusNm;
      });
    }
    return strips.filter((s) => s.departure === HOME || s.arrival === HOME || !s.departure || !s.arrival);
  }, [strips, whazzupPilots, showRadius, radiusNm]);

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-sm font-bold tracking-widest text-neutral-400">
          {t('GLOBAL LIST')} ({filtered.length}) –{' '}
          {showRadius
            ? t('within {radius}NM of {icao}', { radius: radiusNm, icao: HOME })
            : t('{icao} as origin/destination (or flight plan incomplete)', { icao: HOME })}
        </h2>
        <button
          onClick={() => setShowRadius((v) => !v)}
          className={`h-8 border px-3 font-mono text-xs font-bold tracking-wide ${
            showRadius
              ? 'border-radar-cyan bg-radar-cyan/10 text-radar-cyan'
              : 'border-radar-line text-neutral-500 active:bg-radar-hover'
          }`}
          title={t('Show all aircraft within {radius}NM of {icao} regardless of the flight plan (live position from the IVAO Tracker API; radius in the menu ⚙ under VIEW)', { radius: radiusNm, icao: HOME })}
        >
          Show Traffic within {radiusNm} NM
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-dashed border-radar-line p-6 text-center font-mono text-sm text-neutral-600">
          {showRadius
            ? t('No flights with a known position within {radius}NM.', { radius: radiusNm })
            : t('No flights with {icao} as origin/destination or an incomplete flight plan.', { icao: HOME })}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((strip) => (
            <FlightStrip
              key={strip.callsign}
              strip={strip}
              direction={displayDirection(strip)}
              muted
              {...stripProps}
            />
          ))}
        </div>
      )}
    </section>
  );
}
