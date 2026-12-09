import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import FlatDropdown from './FlatDropdown.jsx';
import { useSetting, setSetting } from '../../settings/store.js';
import {
  suggestSid,
  suggestStar,
  sortSidsByDesignator,
  runway18Last,
  firstRouteWaypoint,
  RUNWAY_CONFIGS,
  VFR_REPORTING_POINTS,
  STAR_TRANSITIONS,
  resolveKnownWaypointStem,
} from '../../constants/eddfProcedures.js';
import { airport } from '../../airport/profile.js';
import { TAIL_LIMIT_KT } from '../../utils/windComponents.js';

import { t } from '../../i18n/index.js';
// Pilots sometimes file the complete SID/STAR designator instead of just the
// entry waypoint (e.g. "MARUN8M" instead of "MARUN") - resolveKnownWaypointStem
// strips that down to the real waypoint stem by matching against every
// waypoint this connector actually knows a procedure for, rather than
// guessing a fixed letter count. SIDs and STARs draw from different known-
// waypoint sets (the chart's SID-table waypoints vs. the arrival transition
// list), so each direction resolves against its own.
// The entry waypoint skips a leading "DCT" (firstRouteWaypoint): "DCT MARUN ..."
// gets the SIDs of MARUN, not of "DCT".
function firstWaypoint(route, sidTable) {
  return resolveKnownWaypointStem(firstRouteWaypoint(route), Object.keys(sidTable || {}));
}

function lastWaypoint(route) {
  const tokens = (route || '').trim().split(/\s+/).filter(Boolean);
  return resolveKnownWaypointStem(tokens[tokens.length - 1] || '', STAR_TRANSITIONS);
}

// Opened from the IFR-Clearance ground-status step. Suggests EDDF SIDs (by
// first route waypoint) or STARs (by last route waypoint) for the current
// runway config, then just calls onSelect with the chosen procedure name -
// this rides on the same #LBWP waypoint-label field as plain waypoints and
// headings (Aurora's own label system documents "Waypoint" as showing the
// active cleared waypoint, STAR, SID, or procedure - so this is exactly what
// real Aurora expects there, not a workaround).
// vfrMode (pure-V flight plan, or a Y/Z strip toggled to VFR - see
// VfrIfrToggle.jsx) swaps the whole SID/STAR suggestion out for EDDF's fixed
// mandatory VFR reporting points instead - a flight operating VFR was never
// going to be flying a charted RNAV SID/STAR in the first place.
// A picked SID also reports its runway (the chart column it was taken from):
// the strip's runway field follows it. avoidRwy18: the tailwind on runway 18 is
// at its limit (utils/windComponents.js) - its SIDs go to the bottom of the
// list, the Centerbahn's alternatives lead (even a starred 18 SID).
export default function SidStarPicker({
  route,
  isDeparture,
  runwayConfig,
  clearedRunway,
  sidTable,
  vfrMode,
  aircraftType,
  wakeTurbulence,
  avoidRwy18,
  onSelect,
  onClose,
}) {
  const waypoint = isDeparture ? firstWaypoint(route, sidTable) : lastWaypoint(route);
  // The controller's starred procedures (settings menu, tab SCHNELLWAHL): pinned
  // to the top of the list, ★ on each row adds/removes one.
  const favorites = useSetting((s) => s.quick.favoriteProcedures);

  // climbBySid / runwayBySid: a picked SID's initial climb (hundreds of feet,
  // from the chart cell's colour - see suggestSid) and its runway ride along
  // with onSelect, since the dropdown itself only deals in the display strings.
  const { options, climbBySid, runwayBySid } = useMemo(() => {
    if (vfrMode) return { options: VFR_REPORTING_POINTS };
    let result;
    if (isDeparture) {
      const candidates = suggestSid(waypoint, runwayConfig, clearedRunway, sidTable);
      const sorted = sortSidsByDesignator(candidates, { aircraftType, wakeTurbulence });
      result = {
        options: sorted.map((s) => s.sid),
        climbBySid: new Map(sorted.map((s) => [s.sid, s.climb])),
        runwayBySid: new Map(sorted.map((s) => [s.sid, s.runway])),
      };
    } else {
      result = { options: suggestStar(waypoint, runwayConfig).map((s) => `${waypoint} ${s.code}`) };
    }
    // stable: favourites first, everything else keeps the chart ranking
    const ordered = [...result.options.filter((o) => favorites.includes(o)), ...result.options.filter((o) => !favorites.includes(o))];
    return { ...result, options: avoidRwy18 && result.runwayBySid ? runway18Last(ordered, (o) => result.runwayBySid.get(o)) : ordered };
  }, [vfrMode, isDeparture, waypoint, runwayConfig, clearedRunway, sidTable, aircraftType, wakeTurbulence, favorites, avoidRwy18]);

  // What the tailwind limit did to this list, said in the list itself.
  const rwy18Notice = (() => {
    const watched = airport().runways.tailwindWatch?.runway; // EDDF: 18
    if (!avoidRwy18 || vfrMode || !isDeparture || !runwayBySid || !watched) return undefined;
    if (!options.some((o) => runwayBySid.get(o) === watched)) return undefined;
    const center = RUNWAY_CONFIGS[runwayConfig]?.centerRunway;
    const values = { runway: watched, limit: TAIL_LIMIT_KT, center };
    if (!options.some((o) => runwayBySid.get(o) !== watched)) {
      return t('⚠ Tailwind on runway {runway} from {limit} kt - the chart only has runway {runway} for this waypoint.', values);
    }
    return center
      ? t('⚠ Tailwind on runway {runway} from {limit} kt: SIDs from {center} first, runway {runway} at the bottom.', values)
      : t('⚠ Tailwind on runway {runway} from {limit} kt: SIDs of the other runways first, runway {runway} at the bottom.', values);
  })();

  const toggleFavorite = (opt) =>
    setSetting('quick.favoriteProcedures', favorites.includes(opt) ? favorites.filter((f) => f !== opt) : [...favorites, opt]);

  if (options.length === 0) {
    // Portalled to <body>: each strip row is wrapped (see
    // InboundOutboundBoard's drag handle) in an opacity-60 div, and
    // opacity<1 creates a new stacking context - without the portal this
    // fixed z-50 popover gets trapped inside that per-strip context, so any
    // strip rendered later in the list paints over it.
    return createPortal(
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={onClose}>
        <div
          className="w-72 rounded-none border border-radar-line bg-radar-panel p-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <p className="font-mono text-sm text-neutral-300">
            {t('No known {icao} {kind} procedure found for waypoint "{waypoint}". Please enter it by hand in the WPT field.', {
              icao: airport().icao,
              kind: isDeparture ? 'SID' : 'STAR',
              waypoint: waypoint || '?',
            })}
          </p>
          <button
            className="mt-3 h-9 w-full rounded-none border border-radar-line text-neutral-300 active:bg-radar-line"
            onClick={onClose}
          >
            {t('Close')}
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <FlatDropdown
      options={options}
      activeValue={null}
      favorites={vfrMode ? undefined : favorites}
      onToggleFavorite={vfrMode ? undefined : toggleFavorite}
      header={
        !vfrMode && !isDeparture
          ? t('Counter cannot be extracted from the chart (see README) - the letter only shows north/south routing.')
          : rwy18Notice
      }
      onSelect={(value) => {
        onSelect(value, climbBySid?.get(value), runwayBySid?.get(value));
        onClose();
      }}
      onClose={onClose}
    />
  );
}
