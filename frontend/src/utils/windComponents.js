import { parseMetarWeather } from './metar.js';
import { airport } from '../airport/profile.js';

// Wind components for the runways of the airport, from the METAR wind.
//
// Headings as the profile lists them (profile.runways.headings) - MAGNETIC, as the charts print them (EDDF:
// every runway 25 (25L/25C/25R) points 246 degrees, every 07 066, runway 18 180). A METAR gives the wind TRUE,
// so a runway is turned to true first: heading + profile.magneticDeclinationDeg (EDDF +3.6 E, so 25 = 249.6).
// Compared directly, every component was off by the declination: a 270 wind on runway 18 showed no headwind
// where there are 0.5 kt, and the tailwind of runway 18 (the SID limit) was judged on the wrong angle.
const { headings: HEADINGS, tailwindWatch: WATCH } = airport().runways;
const DECLINATION_DEG = airport().magneticDeclinationDeg;
export const RUNWAY_HEADINGS = Object.fromEntries(HEADINGS.map((h) => [h.runway, h.deg]));

// The watched runway (EDDF: 18, profile.runways.tailwindWatch): a tailwind of 10.0 kt is a caution (yellow),
// 15.0 kt the limit (red). At the limit its SIDs stop leading the SID list (SidStarPicker) and the header warns.
// Airports without a watched runway never get a warning (the rwy18/tail18/severity18/avoidRwy18 names are
// historic - they always mean "the watched runway").
export const TAIL_CAUTION_KT = WATCH?.cautionKt ?? 10;
export const TAIL_LIMIT_KT = WATCH?.limitKt ?? 15;

const KT_PER_MPS = 1.943844;
const round1 = (x) => Math.round(x * 10) / 10 || 0; // "|| 0": never "-0"

// One wind value against one runway heading. head > 0 is headwind, < 0 tailwind;
// cross > 0 is wind from the right. A variable wind (VRB) has no direction, so it
// is judged at its worst: full tailwind and full crosswind.
function against(dir, speed, heading) {
  if (dir === 'VRB') return { head: -speed, cross: speed };
  const angle = ((Number(dir) - heading) * Math.PI) / 180;
  return { head: speed * Math.cos(angle), cross: speed * Math.sin(angle) };
}

// wind: { dir: '270' | 'VRB', speed, gust } in knots. null for a runway nobody knows.
export function runwayWind(wind, key) {
  const heading = RUNWAY_HEADINGS[key]; // magnetic - what the tooltip shows
  if (heading == null) return null;
  const trueHeading = heading + DECLINATION_DEG; // what the wind is measured against
  return {
    runway: String(key),
    heading,
    mean: against(wind.dir, wind.speed, trueHeading),
    gust: wind.gust ? against(wind.dir, wind.gust, trueHeading) : null,
  };
}

// The strongest tailwind a runway sees - mean wind or gust, whichever is worse - in knots (0 = none).
export function tailwind(rw) {
  return Math.max(0, -rw.mean.head, rw.gust ? -rw.gust.head : 0);
}

// 'limit' (from 15.0 kt) | 'caution' (from 10.0 kt) | null - judged at the 0.1 kt the display shows.
export function tailSeverity(tailKt) {
  const t = round1(tailKt);
  return t >= TAIL_LIMIT_KT ? 'limit' : t >= TAIL_CAUTION_KT ? 'caution' : null;
}

// Everything the header and the SID list need from one METAR: the components for
// the active direction (a runway config id), for the watched runway, and for all
// listed runways (tooltip). null while there is no METAR wind.
export function windReport(metar, runwayConfig) {
  const raw = parseMetarWeather(metar).wind;
  if (!raw) return null;
  const kt = (v) => (raw.unit === 'MPS' ? v * KT_PER_MPS : v);
  const wind = { dir: raw.dir, speed: kt(raw.speed), gust: raw.gust == null ? null : kt(raw.gust) };
  const rwy18 = WATCH ? runwayWind(wind, WATCH.runway) : null;
  const tail18 = rwy18 ? tailwind(rwy18) : 0;
  const severity18 = rwy18 ? tailSeverity(tail18) : null;
  return {
    wind,
    active: runwayWind(wind, runwayConfig),
    rwy18,
    all: HEADINGS.map((h) => runwayWind(wind, h.runway)),
    tail18,
    severity18,
    avoidRwy18: severity18 === 'limit',
  };
}

// "HW 7 (12) · TW – · XW 3R (5)": all three components always stand there, the one
// that does not apply shows "–" (a runway has a head- OR a tailwind). Whole knots
// unless `decimals` says otherwise, the value in brackets is the gust. HW/TW and
// R/L follow what is displayed - "0" is a headwind of 0 and has no side.
export function formatRunwayWind(rw, decimals = 0) {
  const n = (x) => Math.abs(x).toFixed(decimals);
  const zero = (x) => Number(n(x)) === 0;
  const gust = (pick) => (rw.gust ? ` (${n(pick(rw.gust))})` : '');
  const tail = rw.mean.head < 0 && !zero(rw.mean.head);
  const along = `${n(rw.mean.head)}${gust((c) => c.head)}`;
  const side = zero(rw.mean.cross) ? '' : rw.mean.cross > 0 ? 'R' : 'L';
  return `HW ${tail ? '–' : along} · TW ${tail ? along : '–'} · XW ${n(rw.mean.cross)}${side}${gust((c) => c.cross)}`;
}
