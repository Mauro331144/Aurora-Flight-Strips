import { airport } from '../airport/profile.js';

// An outbound that has left the ground no longer needs its clearance buttons
// (IFR CLR ... TO). The field elevation (profile.elevationFt; EDDF: 361 ft - Aurora's
// label reads A004 for an aircraft on the ground) - so "airborne" means clearly above that: a parked
// or taxiing aircraft's altitude is the elevation only to within a few tens of feet
// (a real record: 362 ft at a stand), so the margin keeps the buttons from flickering
// on the ground, while a climbing aircraft passes it within seconds of lift-off.
export const FIELD_ELEVATION_FT = airport().elevationFt;
export const AIRBORNE_MARGIN_FT = 100;

// altitudeFt: the strip's live altitude in feet (utils/live.js liveValue), null when unknown.
export function isAirborne(altitudeFt) {
  return altitudeFt != null && Number(altitudeFt) > FIELD_ELEVATION_FT + AIRBORNE_MARGIN_FT;
}

// Below this ground speed an aircraft down at field level is on the ground, not in
// the last 100 ft of its final.
export const TAXI_SPEED_KT = 50;

const known = (v) => v != null && v !== '' && Number.isFinite(Number(v));

// An inbound on the ground - its approach pre-selection (RWY, APP) is done with:
// Aurora's own on-ground flag ('1' in #TRPOS), or, because that flag can be missing
// or wrong, an altitude at field level AND a slow speed. altitude/speed: the live
// values (utils/live.js), null when unknown - unknown never counts as "on the ground".
export function isOnGround({ onGround, altitude, speed }) {
  if (onGround === '1') return true;
  return (
    known(altitude) &&
    known(speed) &&
    Number(altitude) <= FIELD_ELEVATION_FT + AIRBORNE_MARGIN_FT &&
    Number(speed) < TAXI_SPEED_KT
  );
}
