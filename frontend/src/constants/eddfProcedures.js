import { airportLocalHour } from '../utils/time.js';
import { airport } from '../airport/profile.js';

import { t } from '../i18n/index.js';
// Runway/SID/STAR/approach reference data of the airport this connector serves. Every
// value comes from the airport profile (airports/<ICAO>.json, see airport/profile.js);
// the comments below describe where the Frankfurt (EDDF) values came from.
//
// SIDs are NOT kept here: for EDDF, QV_EDDF_AIRAC2610.pdf's SID table is parsed at
// build time (backend/src/pdf/QuickviewParser.js) and pushed to the frontend
// as `airport:sidTable` - see useAuroraSocket.js's `sidTable` state and
// suggestSid() below (other airports: the table of the profile). There is deliberately no hand-curated fallback any
// more: its counters were placeholders, and "no chart data" has to read as
// "no suggestion", not as procedures nobody ever published.
const A = airport();
const R = A.runways;

export const RUNWAY_CONFIGS = Object.fromEntries(
  R.configs.map((c) => [c.id, { runways: c.runways, centerRunway: c.centerRunway, starDesignators: c.stars }])
);

// Standard Centerbahn (25C/07C) crossing points, as given - fixed values, not
// derived from anything. Which one is "correct" for a given strip depends on
// whether its (eventual, PDF-driven) gate sits on the Nord or Süd apron; until
// that lands this is a flat per-runway-config choice with no smart default.
export const CROSSING_POINTS = Object.fromEntries(R.configs.map((c) => [c.id, c.crossingPoints]));

// Arrival transition/entry fixes for the RNAV STARs. Only DEBHI's direction
// is explicitly stated in the source SOP; the rest are left unlabeled rather
// than guessed - see suggestStar() below, which filters by runway config
// only and leaves the Nord/Süd pick to the controller.
//
// RAMOB/ETARU/OSPUL/TABUM/UBENO/MASIR were added 2026-09-13 after reading
// QV_EDDF_APP_AIRAC2513.pdf's "Wichtige Wegpunkte EDDF" table directly (the
// four official PDFs, not the VATSIM SOP, are this project's source of
// truth) - SPESA/KERAX appear in both sources, which cross-confirms them.
// That table also prints per-waypoint counter+letter routing tokens (e.g.
// "4A/B") the same way the SID table does, which is what full "DEBHI1A"-style
// STAR designators would need - but unlike the SID table, this one only
// lives in the APP quickview, where pdf-parse's getTable() throws (the same
// confirmed library bug noted in GateListParser/README), and its getText()
// fallback interleaves this chart's dense multi-column layout into one
// linear stream with no reliable row/waypoint association. Regex-guessing
// which counter belongs to which waypoint from that jumble would risk
// exactly the kind of fabricated SID/STAR data the brief explicitly forbids,
// so STAR counters stay unextracted - suggestStar() below still returns bare
// letters only, and SidStarPicker surfaces that gap in the UI itself rather
// than silently showing an incomplete designator as if it were complete.
export const STAR_TRANSITIONS = A.procedures.starTransitions;

export const APPROACH_TYPES = A.approachTypes;

// Mandatory VFR reporting points for EDDF, used in place of the SID/STAR
// dropdown whenever a strip's flight rules are V (or Y/Z toggled to VFR
// mode) - see VfrIfrToggle.jsx. Short designators (not the phonetic spelling
// - N/L/R1/S), matching what actually fits a strip's waypoint field.
export const VFR_REPORTING_POINTS = A.vfr.reportingPoints;

// A VFR reporting point clearance is capped at the control zone's own
// ceiling - 1500ft, always, not SID-dependent like a SID's initial climb (see
// suggestSid). Same bare-hundreds-of-feet convention as every altitude here.
export const VFR_CLEARED_ALTITUDE_FT = A.vfr.clearedAltitude;

// Pilot-intention memo for VFR strips - a pure local note (never sent to
// Aurora, no #LBWP/#LBALT equivalent exists for "what is this pilot about to
// do"), same local-only channel as ground-status/pushback/VfrIfrToggle.
export const PILOT_INTENTIONS = [t('Zone entry'), t('Zone exit'), 'Low Approach', 'Full Stop Landing', 'Stop and Go', t('Practice ILS approach')];

// Nordwestbahn (07L/25R - same physical runway, opposite ends) is closed to
// VFR traffic and to a specific set of types (other Heavies/Supers, e.g.
// B777/A350, are explicitly fine) - a real EDDF operational restriction.
// "B74" is a deliberate prefix match, not an exact type code, covering the
// whole B742/B744/B747-8 family per the brief's own "B74*" wildcard notation.
// (Names kept for EDDF's "Nordwestbahn"; for any airport this is profile.runways.restricted - the
// runways closed to VFR and to the listed types. No such rule in the profile = nothing is restricted.)
const RESTRICTED = R.restricted;
const NORDWESTBAHN_RESTRICTED_PREFIXES = RESTRICTED?.typePrefixes ?? [];
export const NORDWESTBAHN_RUNWAYS = RESTRICTED?.runways ?? [];

export function isNordwestbahnRestricted(aircraftType, flightRules) {
  if (!RESTRICTED) return false;
  if (RESTRICTED.vfr && flightRules === 'V') return true;
  const type = (aircraftType || '').toUpperCase();
  return NORDWESTBAHN_RESTRICTED_PREFIXES.some((p) => type.startsWith(p));
}

// Outbounds never get 07L/25R at all (not just restricted types) - a
// stricter, direction-only filter on top of runwaysForConfig, so inbound's
// own disabledOptions-based (still visible, just greyed out) treatment above
// is untouched.
export function departureRunwaysForConfig(runwayConfig) {
  return runwaysForConfig(runwayConfig).filter((r) => !NORDWESTBAHN_RUNWAYS.includes(r));
}

// EDDF's published Transition Altitude - read directly off
// QV_EDDF_APP_AIRAC2513.pdf's own text ("Transition Altitude (TA): 5000ft"),
// not invented. Above it, an altitude is a Flight Level; at or below it,
// it's a plain QNH altitude in hundreds of feet with no "FL" prefix. This is
// the fixed threshold, not the QNH-dependent Transition LEVEL (used only
// when climbing back through it, and which needs a live QNH this connector
// has no source for) - see formatAltitudeOrFL.
export const TRANSITION_ALTITUDE_FT = A.transitionAltitudeFt;

// Formats a raw live altitude in feet (Aurora's #TRPOS field or the IVAO
// Tracker API's lastTrack.altitude - both plain feet) as "FL241" (24063ft)
// or "045" (4521ft, below the transition altitude - no FL prefix), per the
// brief's own worked examples. Returns null for anything unparseable so
// callers can fall back to "no live value" rather than showing "FL"/"NaN".
export function formatAltitudeOrFL(rawFeet) {
  const feet = Number(rawFeet);
  if (!Number.isFinite(feet)) return null;
  const hundreds = String(Math.round(feet / 100)).padStart(3, '0');
  return feet > TRANSITION_ALTITUDE_FT ? `FL${hundreds}` : hundreds;
}

// The route's entry waypoint for the SID: the first token that is a real waypoint.
// A flight plan often starts "DCT MARUN ..." (direct to the first fix) - DCT is no
// waypoint, the SID belongs to the one after it (any case, also "DCT DCT X"); a
// speed/level group some pilots put in front ("N0450F350") is none either. A route
// with nothing else gives ''.
const SPEED_LEVEL_GROUP = /^[NMK]\d{3,4}[FSAM]\d{3,4}$/i;
export function firstRouteWaypoint(route) {
  const tokens = (route || '').trim().split(/\s+/);
  return tokens.find((token) => token && token.toUpperCase() !== 'DCT' && !SPEED_LEVEL_GROUP.test(token)) || '';
}

// A pilot who files the complete SID/STAR designator instead of just the
// entry waypoint (e.g. "MARUN8M" instead of "MARUN") would otherwise never
// match STAR_TRANSITIONS/the chart-parsed SID table, both keyed by the bare
// waypoint name - this resolves the real stem by checking whether
// the raw token *starts with* any waypoint from the given known set, rather
// than guessing a fixed character count (EDDF's own waypoints aren't uniform
// length - FKS is 3 letters, most others are 5). Falls back to the raw token
// unchanged if nothing matches, which the existing "no known procedure
// found" UI already handles gracefully.
// German flight plans commonly file the complete SID/STAR designator instead
// of the bare entry/exit waypoint (e.g. "ANEKI2L" instead of "ANEKI") - the
// counter digit(s) + single trailing letter this project's own
// generateSidString() appends when building a designator string, in reverse.
// Stripped by this fixed pattern first, not just via prefix-matching against
// the known-waypoint list below: a prefix match only recognizes a waypoint
// this tool already has chart/fallback data for, while the suffix itself is
// a mechanically-recognizable pattern regardless of whether the resulting
// stem is a known procedure yet - the first live-test's report that a filed
// SID designator wasn't "recognized as a valid suggestion".
const SID_STAR_DESIGNATOR_SUFFIX_RE = /\d+[A-Z]$/;

export function resolveKnownWaypointStem(rawToken, knownWaypoints) {
  const token = (rawToken || '').toUpperCase();
  if (!token) return token;
  const known = new Set(knownWaypoints);
  if (known.has(token)) return token;

  const stripped = token.replace(SID_STAR_DESIGNATOR_SUFFIX_RE, '');
  if (stripped && known.has(stripped)) return stripped;

  const prefixMatch = [...known].find((w) => token.startsWith(w));
  if (prefixMatch) return prefixMatch;

  // Neither matched a known waypoint - still strip the designator suffix if
  // present, so the return value is always "the plain waypoint", known or
  // not, per the brief: stripping is unconditional, not gated on the result
  // already being catalogued.
  return stripped || token;
}

export function runwaysForConfig(runwayConfig) {
  return RUNWAY_CONFIGS[runwayConfig]?.runways || [];
}

export function crossingPointsForConfig(runwayConfig) {
  return CROSSING_POINTS[runwayConfig] || [];
}

// EDDF waypoint->SID string generation: full waypoint name + the SID's
// counter+designator, then a space and the cleared runway (e.g. MARUN + 3W +
// 25C -> "MARUN3W 25C") - standard ICAO SID naming, matching real-world EDDF
// references.
//
// Previously dropped the waypoint's last letter (`.slice(0, -1)`, "MARUN" ->
// "MARU3W") per an earlier, explicit instruction - flagged at the time as
// unverified and worth a second look if that instruction turned out to be
// mistaken. The third live-test round confirmed exactly that: real generated
// strings like "ANEK1L" (ANEKI's own last letter dropped) were rejected as
// stale/wrong, and the round's own worked example of the CORRECT designator
// ("ANEKI2L") keeps the full "ANEKI". Truncation removed entirely rather
// than adjusted - nothing in any source ever asked for a partial waypoint
// name, only the original instruction did, and that instruction is now
// confirmed wrong.
export function generateSidString(waypoint, designator, counter, runway) {
  return `${(waypoint || '').toUpperCase()}${counter}${designator} ${runway}`;
}

// Missed Approach / Go-Around: altitude is fixed regardless of runway, same
// bare-hundreds-of-feet convention as a SID cell's initial climb.
// (profile.goAround - an airport without it has altitude null: the go-around button then sets no altitude)
const GA = A.goAround;
export const GO_AROUND_ALTITUDE_FT = GA.altitude;

// Published missed-approach waypoint per landing runway. 25C/07C (Centerbahn)
// have no distinct named fix - "RWY TRACK" per the brief, a free-text
// waypoint-label value like any other (same #LBWP channel as a SID name).
const GO_AROUND_WAYPOINT_BY_RUNWAY = GA.waypoints;

// What generateApproachString() writes: an approach type without its variant letter, optionally X/Y/Z, then the
// runway ("ILSY25R"). Built from the profile's approach types ("ILS Z" -> stem ILS); no types = never matches.
const APPROACH_STEMS = [...new Set(A.approachTypes.map((t) => t.split(/\s+/)[0].toUpperCase()))];
const APPROACH_STRING = APPROACH_STEMS.length ? new RegExp(`^(?:${APPROACH_STEMS.join('|')})[XYZ]?(\\d{2}[LCR]?)$`) : /$^/;

// The runway a go-around is flown for: the RWY field - or, when it was never filled (CLRD APP asks for
// the runway in its own popup and writes only the approach string into the waypoint label, "ILSY25R"),
// the runway at the end of that string. Without this the go-around left the approach string in the
// waypoint field instead of the missed-approach fix.
export function goAroundRunway(strip) {
  if (strip?.runway) return strip.runway;
  const approach = String(strip?.waypointLabel || '').toUpperCase().replace(/\s+/g, '').match(APPROACH_STRING);
  return approach ? approach[1] : null;
}

export function goAroundWaypointForRunway(runway) {
  return GO_AROUND_WAYPOINT_BY_RUNWAY[runway] || null;
}

// Which sector a go-around on a given runway is coordinated with first - only
// the two cases the brief actually specifies (07L/18 have none, see
// resolveGoAroundTarget's own comment on what that means in practice).
const GO_AROUND_PRIMARY_SECTOR_BY_RUNWAY = GA.sectors;
const GO_AROUND_SECONDARY_SECTOR = GA.secondary;
const GO_AROUND_ARRIVAL = GA.arrival;
// Checked in exactly this order; the first one online wins.
const GO_AROUND_GLOBAL_FALLBACK = GA.fallback;

// Resolves which online station a "<callsign> GOING AROUND" notification
// should go to, in this order: the runway's own sector (N/S approach), the
// arrival station (EDDF_A_APP - next to a general approach it is the one that
// flies the finals), the general approach (EDDF_APP), then the fixed global
// chain (Center), else null (nobody online - send nothing, per the brief).
// `onlineStations` is the live #ATC-derived set this tool already polls
// (FlightStrip's neighborAtc prop) - never invented/assumed online.
//
// ownCallsign: the connected controller's own station. It is NOT in
// onlineStations (App.jsx filters it out), so without it the walk skipped
// "me" as offline and sent an Approach controller's own go-around to Center.
// - Me at any place of the order: I am the one responsible, nobody to notify.
// - A sector seat (N or S approach) never passes it on past the approach
//   stations: N+S run as a pair, so when the other half or the arrival is not
//   there I am the approach - Center is not told about my own go-around.
// 07L and 18 aren't in GO_AROUND_PRIMARY_SECTOR_BY_RUNWAY - the brief's own
// sector list only ever names 25R and "25L, 07R, 25C, 07C", never 07L
// (Nordwestbahn's other end) or 18, so those resolve straight to the
// arrival/general-approach/global-chain fallback instead of guessing a sector.
export function resolveGoAroundTarget(runway, onlineStations, ownCallsign) {
  const online = new Set((onlineStations || []).map((s) => s.station));
  const approach = [GO_AROUND_PRIMARY_SECTOR_BY_RUNWAY[runway], GO_AROUND_ARRIVAL, GO_AROUND_SECONDARY_SECTOR];
  const sectorSeat = Boolean(ownCallsign) && Object.values(GO_AROUND_PRIMARY_SECTOR_BY_RUNWAY).includes(ownCallsign);
  const candidates = sectorSeat ? approach.slice(0, 2) : [...approach, ...GO_AROUND_GLOBAL_FALLBACK];
  for (const station of candidates) {
    if (!station) continue;
    if (station === ownCallsign) return null;
    if (online.has(station)) return station;
  }
  return null;
}

// SID suggestions for a departure from the parsed chart: `sidTable` is
// { WAYPOINT: [{designator, counter, flag, tier, runways, climb}] } (see
// QuickviewParser.js). Candidates are every cell sitting in the runway column
// this departure was cleared for (falls back to the config's Centerbahn if
// none picked yet) or in the runway-18 column - Piste 18 departures run
// independently of the active Betriebsrichtung, so they're always offered
// alongside. A cell merged across two columns (25C+25L, 07C+07R) is valid for
// both and yields ONE candidate carrying the runway that was asked for - the
// Centerbahn unless the strip was cleared for the other one. That `runway` is
// what a picked SID writes into the strip's runway field (FlightStrip), which
// is why a strip already set to 18 still gets the Centerbahn's SIDs: picking
// one moves the runway back.
//
// Each candidate also carries what the chart says about it: `tier`
// ('preferred' = bold, "bevorzugt zu vergeben"; 'approval' = bracketed, needs
// Arrival/Departure/Center approval; 'normal'), `flag` ('*' = heavies with 2
// engines, '°' = 22-07lcl, 3/4-engine H/J only) and `climb` - the initial
// climb in hundreds of feet read off the cell's colour (white 4000ft, blue
// 5000ft, yellow FL070), or null if that colour matched no legend entry, in
// which case callers leave the altitude alone.
export function suggestSid(firstWaypoint, runwayConfig, clearedRunway, sidTable) {
  const waypoint = (firstWaypoint || '').toUpperCase();
  const cells = sidTable?.[waypoint] || [];
  const main = clearedRunway && !R.independent.includes(clearedRunway) ? clearedRunway : RUNWAY_CONFIGS[runwayConfig]?.centerRunway;
  const runways = new Set([main, ...R.independent]);
  return [...runways].flatMap((runway) =>
    cells
      .filter((cell) => cell.runways.includes(runway))
      .map((cell) => ({
        ...cell,
        runway,
        waypoint,
        sid: generateSidString(waypoint, cell.designator, cell.counter, runway),
      }))
  );
}

// Engine-count heuristic by ICAO type-designator prefix: the backend can't
// always recover a true engine count from the flight plan's equipment field,
// so this approximates it from the aircraft type instead. Twin-engine is
// assumed for anything not on this short list - true for the overwhelming
// majority of EDDF's actual widebody traffic (A330/B777/A350/B787 etc.), so
// only the genuine quads/tri-jets need listing.
const NON_TWIN_ENGINE_PREFIXES = ['A388', 'B74', 'A34', 'MD11', 'DC10', 'L101'];

function isTwinEngine(aircraftType) {
  const type = (aircraftType || '').toUpperCase();
  return !NON_TWIN_ENGINE_PREFIXES.some((p) => type.startsWith(p));
}

// Designator P ("...für 1-/2-motorige Propellerflugzeuge") needs to tell
// props apart from jets - a second, equally approximate type-prefix list,
// scoped to the turboprops that actually show up at EDDF (regional/feeder
// traffic).
const PROP_TYPE_PREFIXES = ['AT7', 'AT4', 'DH8', 'SF34', 'BE20', 'B350', 'C208', 'PC12', 'JS41'];

function isPropType(aircraftType) {
  const type = (aircraftType || '').toUpperCase();
  return PROP_TYPE_PREFIXES.some((p) => type.startsWith(p));
}

// Who a designator is FOR, per the chart's own "Häufige Designatoren" legend
// and footnotes ("* Zu nutzen für Heavies mit 2 Triebwerken", "° Nur von
// 22-07lcl, nur 3/4 engines H/J") plus the Auftraggeber's designator list.
// -1 = the chart reserves it for other traffic, 0 = allowed, 1 = positively
// matches this flight, 2 = very strongly (N at night for 3/4-engine heavies).
// What the chart PREFERS (bold / bracketed) is a separate axis - the tier, see
// sortSidsByDesignator. K/L/U/W/X/Y and the non-RNAV A/B/C/Q/T have no legend
// restriction of their own, so the chart's tier alone decides them: 4W is bold
// (= preferred) on 25C in this AIRAC, not an "only on request" SID.
function designatorFit({ designator, waypoint }, flightData, hour) {
  // These designator meanings are EDDF's chart legend - another airport's letters mean something else.
  if (A.procedures.sidRules !== 'eddf') return 0;
  const wtc = flightData?.wakeTurbulence;
  const heavy = wtc === 'H' || wtc === 'J';
  const twin = isTwinEngine(flightData?.aircraftType);
  const night = hour >= 22 || hour < 7;

  switch (designator) {
    case 'D': // legend "H, 22-07lcl L/M/H"
      return heavy || night ? 1 : -1;
    case 'E': // legend "Light/Medium", 07-22lcl
      return !heavy && !night ? 1 : -1;
    case 'F': // legend "2 engine heavy"
      return heavy && twin ? 1 : -1;
    case 'G': // legend "2 engine heavy" - F's fallback, except at OBOKA where it IS the heavy SID
      if (!(heavy && twin)) return -1;
      return waypoint === 'OBOKA' ? 1 : 0;
    case 'H':
    case 'M': // legend "Alle ausser 2 engine H"
      return heavy && twin ? -1 : 0;
    case 'N': // legend "22-07lcl 3/4 engines H/J"
      return night && heavy && !twin ? 2 : -1;
    case 'P': // 1-/2-engine props only
      return isPropType(flightData?.aircraftType) ? 1 : -1;
    case 'R': // runway 18 north (left turn), 23-07lcl
      return hour >= 23 || hour < 7 ? 1 : 0;
    case 'S': // legend "Alle RWY18 ausser ULKIG"
      return waypoint === 'ULKIG' ? -1 : 0;
    default:
      return 0;
  }
}

const TIER_RANK = { preferred: 2, normal: 1, approval: 0 };

// Re-sorts suggestSid()'s output so the SID that fits this flight best comes
// first: designators the chart legend reserves for other traffic go last, then
// the ones that positively match (WTC/engines/EDDF local time), then the
// chart's own preference (bold > plain > bracketed). counter is a stable
// tie-breaker only (a chart-revision artifact, not a controller-meaningful
// ranking), so ties stay deterministic instead of jittering between renders.
// Pure/non-mutating - SidStarPicker owns the useMemo this feeds.
export function sortSidsByDesignator(sids, flightData, currentLocalTime = new Date()) {
  const hour = airportLocalHour(currentLocalTime);
  return (sids || [])
    .map((sid) => ({ sid, fit: designatorFit(sid, flightData, hour) }))
    .sort(
      (a, b) =>
        (b.fit >= 0) - (a.fit >= 0) ||
        b.fit - a.fit ||
        (TIER_RANK[b.sid.tier] ?? 1) - (TIER_RANK[a.sid.tier] ?? 1) ||
        Number(a.sid.counter) - Number(b.sid.counter) ||
        a.sid.designator.localeCompare(b.sid.designator)
    )
    .map(({ sid }) => sid);
}

// While the tailwind on runway 18 is at its limit (utils/windComponents.js) the
// SIDs of 18 must not lead the list: everything else - the Centerbahn's
// alternatives - goes first, 18 follows. Stable, so each group keeps its ranking.
export function runway18Last(items, runwayOf) {
  const watched = R.tailwindWatch?.runway; // EDDF: 18; no watched runway = order stays
  const not18 = (item) => runwayOf(item) !== watched;
  return [...items.filter(not18), ...items.filter((item) => !not18(item))];
}

// Returns the STAR designators valid for the current runway config (Nord and
// Süd both offered - see STAR_TRANSITIONS note above on why direction isn't
// auto-picked). lastWaypoint is accepted for future refinement but currently
// only used to decide whether this looks like an EDDF arrival at all.
export function suggestStar(lastWaypoint, runwayConfig) {
  const fix = (lastWaypoint || '').toUpperCase();
  if (!STAR_TRANSITIONS.includes(fix)) return [];
  return RUNWAY_CONFIGS[runwayConfig]?.starDesignators || [];
}

// "Cleared for Approach" waypoint-field string: approach type without spaces
// directly followed by the runway, e.g. "ILS Y" + "25R" -> "ILSY25R".
export function generateApproachString(approachType, runway) {
  return `${(approachType || '').replace(/\s+/g, '')}${runway || ''}`;
}
