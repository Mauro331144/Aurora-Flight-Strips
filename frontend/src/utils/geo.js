import { airport } from '../airport/profile.js';

// Great-circle distance/bearing between two aircraft, from Aurora's own live
// lat/lon (Traffic Position Record fields 5/6, e.g. "50.047797", "8.564934").
// Pure geometry for distance and true bearing - no chart data involved.
const EARTH_RADIUS_NM = 3440.065;

// Magnetic declination of the airport area (profile.magneticDeclinationDeg;
// EDDF: ~+3.6°E per the World Magnetic Model, checked 2026-09-13 via
// magnetic-declination.com, WMM-2025 coefficients). This is one fixed regional
// constant, not a per-waypoint chart figure, but it drifts slowly
// (~0.1-0.2°/year) and isn't tied to a specific AIRAC cycle's exact
// published value, so the magnetic QDM below is a close approximation, not
// a chart-exact one.
const MAGNETIC_DECLINATION_DEG = airport().magneticDeclinationDeg;

// The airport's own reference point (profile.reference; EDDF: 50°02'N 8°34'E
// per Wikipedia/SkyVector, checked 2026-09-14) - used as the center of the
// Global Fallback List's radar filter. Different sources report slightly
// different ARPs for one airport (runway-center vs. airport-center
// conventions), a few hundred meters apart at most - utterly negligible
// against a radius of 50-200 NAUTICAL MILES.
export const AIRPORT_REFERENCE_POINT = airport().reference;

// Real Aurora sends signed decimal degrees ("50.047797", "-0.454295" - seen
// live in a #TRPOS record); the protocol doc's "50.0379N" style (hemisphere
// letter) is accepted too. Without this, a strip's own lat/lon - the fallback
// whenever the IVAO tracker doesn't know the callsign yet - never parsed.
const COORD_RE = /^(-?\d+(?:\.\d+)?)\s*([NSEW])?$/i;

export function parseCoord(raw) {
  if (!raw) return null;
  const m = String(raw).trim().match(COORD_RE);
  if (!m) return null;
  const value = parseFloat(m[1]);
  if (Number.isNaN(value)) return null;
  const dir = (m[2] || '').toUpperCase();
  return dir === 'S' || dir === 'W' ? -Math.abs(value) : value;
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function distanceNm(latA, lonA, latB, lonB) {
  const phi1 = toRad(latA);
  const phi2 = toRad(latB);
  const dPhi = toRad(latB - latA);
  const dLambda = toRad(lonB - lonA);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return EARTH_RADIUS_NM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Returns { distanceNm, trueBearingDeg, magneticBearingDeg } for the bearing
// FROM (latA, lonA) TO (latB, lonB), all in decimal degrees.
export function greatCircle(latA, lonA, latB, lonB) {
  const phi1 = toRad(latA);
  const phi2 = toRad(latB);
  const dLambda = toRad(lonB - lonA);

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const trueBearingDeg = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const magneticBearingDeg = (trueBearingDeg - MAGNETIC_DECLINATION_DEG + 360) % 360;

  return { distanceNm: distanceNm(latA, lonA, latB, lonB), trueBearingDeg, magneticBearingDeg };
}
