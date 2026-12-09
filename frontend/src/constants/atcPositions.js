import { airport } from '../airport/profile.js';

// ATC Position is chosen independently per iPad/browser (each controller picks
// their own seat) - unlike Runway Configuration, it is deliberately NOT synced
// between clients. It only drives which ground-status/crossing-point controls
// this particular device may edit vs. see read-only.
//
// The seats themselves are part of the airport profile (profile.seats.groups): the
// four role groups (delivery/apron/tower/approach) are fixed - the top-down logic
// (topDown.js) depends on them - but which positions a group has (Gesamt/split
// sectors/Arrival/Departure ...) differs per airport. The first position of a
// group is its "whole group" seat.
const SEATS = airport().seats;

export const ATC_POSITION_GROUPS = SEATS.groups;

export const ATC_POSITIONS = ATC_POSITION_GROUPS.flatMap((g) => g.positions);

export function roleGroupFor(position) {
  return ATC_POSITION_GROUPS.find((g) => g.positions.includes(position))?.key || 'other';
}

// Best-effort auto-detection from the connected station callsign (Aurora's
// #CONN, see AuroraSyncService.getOwnCallsign) - common IVAO sector-suffix
// convention (_DEL/_GND/_TWR/_APP, optionally _N_/_S_ for a split sector),
// not an airport-specific verified spec: the rules are profile.seats.callsignRules,
// tried in order. Deliberately conservative: returns
// null (caller keeps whatever was already selected) for anything not
// confidently recognized rather than guessing a specific seat wrong - a
// wrong "Gesamt" default is a minor, easily-corrected inconvenience, but
// EDDF's own Apron split is East/West (not compass-direction-based
// like Tower/Approach), so an _N_/_S_ callsign infix there is deliberately
// NOT guessed into an East/West seat (that rule has no north/south) - only the unambiguous "Apron Gesamt"
// case is.
export function guessAtcPositionFromCallsign(callsign) {
  if (!callsign) return null;
  const cs = callsign.toUpperCase();
  const north = /_N_|_NORD_/.test(cs);
  const south = /_S_|_SUED_|_SÜD_/.test(cs);

  for (const rule of SEATS.callsignRules) {
    const hit = rule.end ? cs.endsWith(rule.end) : rule.has.some((part) => cs.includes(part));
    if (hit) return (north && rule.north) || (south && rule.south) || rule.position;
  }
  return null;
}
