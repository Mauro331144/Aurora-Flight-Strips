import { minutesUntilEto } from './time.js';
import { airport } from '../airport/profile.js';

// What the active board (Inbound / Outbound) shows - shared by the board
// itself and by the Global Fallback List, which offers REAKTIVIEREN for every
// strip the board does NOT show. HOME is the airport this connector serves.
const HOME = airport().icao;

// Inbounds drop off the active board once more than 30 minutes remain to
// their last known route fix (the window is a setting: 15/30/45/60) - Aurora
// has no direct "time to touchdown" field, so this reads the ETO of the last
// fix from #TRPATHL/#TRPATHA (AuroraSyncService.fetchFlightPlan's
// lastFixEto). Emergencies and strips with no path data at all (a brand new
// sighting, or a flight plan with no resolvable route) are never hidden by
// this filter - failing open is safer than a real inbound silently vanishing
// from the board.
const INBOUND_WINDOW_MIN = 30;
export function withinInboundWindow(strip, windowMin = INBOUND_WINDOW_MIN) {
  if (strip.emergency) return true;
  const mins = minutesUntilEto(strip.lastFixEto);
  if (mins === null) return true;
  return mins <= windowMin && mins >= -15;
}

// boardOverride ('inbound' | 'outbound') is the controller's own "this belongs
// on the board" (REAKTIVIEREN in the Global List): it beats the flight-plan
// rules and the inbound window - for a flight whose plan is empty, still
// unfiled or names something else - but never an archived strip (the strip's
// ✕ always wins; REAKTIVIEREN lifts the archive flag again).
export const isInbound = (s, windowMin) =>
  !s.archived && (s.boardOverride === 'inbound' || (s.arrival === HOME && withinInboundWindow(s, windowMin)));
export const isOutbound = (s) => !s.archived && (s.boardOverride === 'outbound' || s.departure === HOME);
export const onBoard = (s, windowMin) => isInbound(s, windowMin) || isOutbound(s);

// Which side a strip is rendered as outside the board's own columns (Global List).
export const displayDirection = (s) => s.boardOverride || (s.arrival === HOME ? 'inbound' : 'outbound');

// The side REAKTIVIEREN puts a strip on - null when the flight plan names no
// EDDF side at all (empty plan, overflight): the controller picks.
export function boardDirectionFor(s) {
  if (s.arrival === HOME) return 'inbound';
  if (s.departure === HOME) return 'outbound';
  return null;
}

// The patch REAKTIVIEREN sends: out of the archive, plus an override only when
// the normal rules would not show the strip (so a plain archived inbound that
// is back in the window stays rule-driven and leaves the board by itself later).
export function reactivatePatch(strip, direction, windowMin) {
  const lifted = { ...strip, archived: false, boardOverride: null };
  const shown = direction === 'inbound' ? isInbound(lifted, windowMin) : isOutbound(lifted);
  return { archived: false, boardOverride: shown ? null : direction };
}
