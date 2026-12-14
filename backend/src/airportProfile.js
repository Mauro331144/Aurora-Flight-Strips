// The airport this connector works for (README "Airport profiles"): ONE JSON per airport - runways and
// configurations, seats, taxi letters, stands, go-around data ... - instead of Frankfurt constants spread over
// the code. The frontend reads it once at start (GET /airport.json), the backend takes its ICAO code,
// station prefixes and runway configurations from it.
//
// sanitize() is the trust boundary: a profile arrives from an iPad (settings editor), from an imported file or
// from the autofill, and several values end up in regular expressions, command arguments and CSS keys - so every
// field is checked for type, format and size, and nothing unknown is kept. The shipped profiles (airports/*.json)
// pass through the same function and must come out unchanged.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { STAND_ID, MAX_STANDS, distanceNm } = require('./stands');

const MAX_BYTES = 1024 * 1024;
const STAND_RANGE_NM = 12; // a stand further from the airport position than this is a typo

class Problem extends Error {}
const bad = (where, why) => {
  throw new Problem(`${where}: ${why}`);
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const object = (v, where) => (isObject(v) ? v : bad(where, 'object expected'));

function text(v, where, { max = 60, re, upper = false, empty = false } = {}) {
  if (typeof v !== 'string') bad(where, 'text expected');
  let s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (upper) s = s.toUpperCase();
  if (!s && !empty) bad(where, 'must not be empty');
  if (s.length > max) bad(where, `longer than ${max} characters`);
  if (s && re && !re.test(s)) bad(where, `"${s}" is not valid here`);
  return s;
}

function num(v, where, min, max, { int = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) {
    bad(where, `${int ? 'whole ' : ''}number from ${min} to ${max} expected`);
  }
  return v;
}

function list(v, where, max, item) {
  if (!Array.isArray(v)) bad(where, 'list expected');
  if (v.length > max) bad(where, `more than ${max} entries`);
  return v.map((x, i) => item(x, `${where}[${i}]`));
}
const uniq = (items) => [...new Set(items)];

// { key: value } with checked keys - the result is a fresh object, so a "__proto__" key cannot get in
// (the key checks are format checks no such name passes).
function record(v, where, max, key, value) {
  const entries = Object.entries(object(v, where));
  if (entries.length > max) bad(where, `more than ${max} entries`);
  const out = {};
  for (const [k, x] of entries) out[key(k, `${where}.${k}`)] = value(x, `${where}.${k}`);
  return out;
}

const RUNWAY = /^\d{2}[LCR]?$/;
const runway = (v, w) => text(v, w, { max: 3, re: RUNWAY, upper: true });
const station = (v, w) => text(v, w, { max: 24, re: /^[A-Z0-9]{2,6}(_[A-Z0-9]{1,6}){1,3}$/, upper: true });
const label = (v, w) => text(v, w, { max: 16, re: /^[A-Z0-9 ]{1,16}$/, upper: true });
const position = (v, w) => text(v, w, { max: 24, re: /^[\p{L}\p{N}][\p{L}\p{N} .\-/]*$/u });

const GROUP_KEYS = ['delivery', 'apron', 'tower', 'approach'];

// What a seat setup looks like where nothing airport specific is known (the autofill's choice, and the default of
// a profile that brings no seats): one seat per role, Approach with its Arrival/Departure slices. The first
// position of a group is its "whole group" seat (frontend constants/topDown.js).
function genericSeats() {
  return {
    groups: [
      { key: 'delivery', label: 'Delivery', positions: ['Delivery'] },
      { key: 'apron', label: 'Apron', positions: ['Apron'] },
      { key: 'tower', label: 'Tower', positions: ['Tower'] },
      { key: 'approach', label: 'Approach', positions: ['Approach', 'Arrival', 'Departure'] },
    ],
    callsignRules: [
      { end: '_DEL', position: 'Delivery' },
      { has: ['_GND', '_APR'], position: 'Apron' },
      { has: ['_TWR'], position: 'Tower' },
      // IVAO names the approach slices <ICAO>_A_APP / <ICAO>_D_APP (EDDF_A_APP); _ARR/_DEP stay as fallbacks.
      // Before '_APP', which these also contain.
      { has: ['_A_APP', '_ARR'], position: 'Arrival' },
      { has: ['_D_APP', '_DEP'], position: 'Departure' },
      { has: ['_APP'], position: 'Approach' },
    ],
    approachColumns: { Approach: ['inbound'], Arrival: ['inbound'], Departure: ['outbound'] },
  };
}

const GENERIC_APPROACH_TYPES = ['ILS', 'RNP', 'RNAV', 'LOC', 'VOR', 'NDB', 'VIS'];

function buildSeats(raw) {
  const S = object(raw ?? genericSeats(), 'seats');
  const groups = list(S.groups, 'seats.groups', 4, (g, w) => {
    const o = object(g, w);
    return {
      key: text(o.key, `${w}.key`, { re: /^(delivery|apron|tower|approach)$/ }),
      label: text(o.label, `${w}.label`, { max: 20 }),
      positions: uniq(list(o.positions, `${w}.positions`, 8, position)),
    };
  });
  if (groups.map((g) => g.key).join() !== GROUP_KEYS.join()) bad('seats.groups', `exactly ${GROUP_KEYS.join(', ')} in this order`);
  const all = groups.flatMap((g) => g.positions);
  if (groups.some((g) => g.positions.length === 0)) bad('seats.groups', 'every group needs at least one position');
  if (new Set(all).size !== all.length) bad('seats.groups', 'a position name may only be used once');

  const known = (v, w) => {
    const p = position(v, w);
    if (!all.includes(p)) bad(w, `"${p}" is not one of the seats`);
    return p;
  };
  const token = (v, w) => text(v, w, { max: 12, re: /^[A-Z0-9_]{2,12}$/, upper: true });
  const callsignRules = list(S.callsignRules ?? [], 'seats.callsignRules', 20, (r, w) => {
    const o = object(r, w);
    const rule = { position: known(o.position, `${w}.position`) };
    if (o.end != null) rule.end = token(o.end, `${w}.end`);
    else rule.has = uniq(list(o.has, `${w}.has`, 4, token));
    if (rule.has && rule.has.length === 0) bad(w, 'needs "end" or a non-empty "has"');
    if (o.north != null) rule.north = known(o.north, `${w}.north`);
    if (o.south != null) rule.south = known(o.south, `${w}.south`);
    return rule;
  });
  const approachColumns = record(S.approachColumns ?? {}, 'seats.approachColumns', 8, known, (v, w) =>
    uniq(list(v, w, 2, (c, cw) => text(c, cw, { re: /^(inbound|outbound)$/ })))
  );
  return { groups, callsignRules, approachColumns };
}

function timezone(v) {
  const s = text(v, 'timezone', { max: 40, re: /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/ });
  try {
    new Intl.DateTimeFormat('en', { timeZone: s });
  } catch {
    bad('timezone', `"${s}" is not a time zone (like Europe/Berlin)`);
  }
  return s;
}

// "V151", "F232A" or a block "V151-178" (at most 300 stands)
function stand(v, w) {
  const s = text(v, w, { max: 14, re: /^[A-Z]{0,3}\d{1,4}[A-Z]?(-\d{1,4})?$/, upper: true });
  const range = /(\d+)-(\d+)$/.exec(s);
  if (range && !(Number(range[1]) < Number(range[2]) && Number(range[2]) - Number(range[1]) < 300)) bad(w, `"${s}" is not a sensible range`);
  return s;
}

// One gate preference of an airline: a stand ("J6"), a block ("A15-25") or a whole pier ("H"), optionally marked /S (used for
// flights from Schengen airports), /N (from non-Schengen ones - only when the airline has both marks) or /R (a remote stand,
// used only when the airline has no other). server.js's gate draw (gates.js) reads them.
function gateToken(v, w) {
  const s = text(v, w, { max: 18, re: /^(?:[A-Z]{0,3}\d{1,4}[A-Z]?(?:-\d{1,4})?|[A-Z]{1,3})(?:\/[SNR])?$/, upper: true });
  stand(s.split('/')[0].replace(/^[A-Z]{1,3}$/, '1'), w); // the block must be sensible, a bare pier letter is fine
  return s;
}

// Everything accepted becomes the clean profile; anything wrong throws a Problem naming the field.
function build(raw) {
  const r = object(raw, 'profile');
  if (r.schema !== 1) bad('schema', 'must be 1');
  const icao = text(r.icao, 'icao', { max: 4, re: /^[A-Z]{4}$/, upper: true });

  const ref = object(r.reference, 'reference');
  const R = object(r.runways, 'runways');
  const ids = new Set();
  const configs = list(R.configs, 'runways.configs', 6, (c, w) => {
    const o = object(c, w);
    const id = text(o.id, `${w}.id`, { max: 6, re: /^[A-Z0-9]{1,6}$/, upper: true });
    if (ids.has(id)) bad(`${w}.id`, `"${id}" exists twice`);
    ids.add(id);
    const runways = uniq(list(o.runways, `${w}.runways`, 12, runway));
    if (runways.length === 0) bad(`${w}.runways`, 'at least one runway');
    const center = o.centerRunway ? runway(o.centerRunway, `${w}.centerRunway`) : null;
    if (center && !runways.includes(center)) bad(`${w}.centerRunway`, `"${center}" is not one of its runways`);
    return {
      id,
      runways,
      centerRunway: center,
      crossingPoints: uniq(list(o.crossingPoints ?? [], `${w}.crossingPoints`, 20, (x, xw) => text(x, xw, { max: 8, re: /^[A-Z0-9]{1,8}$/, upper: true }))),
      stars: list(o.stars ?? [], `${w}.stars`, 8, (s, sw) => {
        const so = object(s, sw);
        return {
          code: text(so.code, `${sw}.code`, { max: 3, re: /^[A-Z0-9]{1,3}$/, upper: true }),
          routing: text(so.routing ?? '', `${sw}.routing`, { max: 20, empty: true }),
        };
      }),
    };
  });
  if (configs.length === 0) bad('runways.configs', 'at least one runway configuration');
  const defaultConfig = text(R.defaultConfig ?? configs[0].id, 'runways.defaultConfig', { upper: true });
  if (!ids.has(defaultConfig)) bad('runways.defaultConfig', `"${defaultConfig}" is not one of the configurations`);
  const watch = R.tailwindWatch == null ? null : object(R.tailwindWatch, 'runways.tailwindWatch');
  const restricted = R.restricted == null ? null : object(R.restricted, 'runways.restricted');

  const GA = object(r.goAround ?? {}, 'goAround');
  const V = object(r.vfr ?? {}, 'vfr');
  const T = object(r.taxi ?? {}, 'taxi');
  const P = object(r.pushback ?? {}, 'pushback');
  const PR = object(r.procedures ?? {}, 'procedures');
  const M = object(r.meta ?? {}, 'meta');
  const letters = uniq(list(T.letters ?? [], 'taxi.letters', 26, (x, w) => text(x, w, { max: 1, re: /^[A-Z]$/, upper: true })));
  // the wizard steps nobody did (frontend airport/draft.js): while the list is not empty the profile counts as incomplete
  const skipped = uniq(list(M.skipped ?? [], 'meta.skipped', 12, (x, w) => text(x, w, { max: 20, re: /^[a-z0-9-]{1,20}$/ })));
  // SIDs by their first waypoint, the way the Frankfurt chart table is read (frontend suggestSid): ANEKI2L is the waypoint
  // ANEKI, counter 2, designator L, for the runways it starts from, with its initial climb in hundreds of feet (or none)
  const sidTable = record(PR.sidTable ?? {}, 'procedures.sidTable', 300, (k, w) => text(k, w, { max: 7, re: /^[A-Z0-9]{3,7}$/, upper: true }), (v, w) =>
    list(v, w, 12, (c, cw) => {
      const o = object(c, cw);
      const runways = uniq(list(o.runways, `${cw}.runways`, 12, runway));
      if (runways.length === 0) bad(`${cw}.runways`, 'at least one runway');
      return {
        designator: text(o.designator, `${cw}.designator`, { max: 2, re: /^[A-Z]{1,2}$/, upper: true }),
        counter: text(String(o.counter), `${cw}.counter`, { max: 2, re: /^\d{1,2}$/ }),
        runways,
        climb: o.climb == null ? null : num(o.climb, `${cw}.climb`, 10, 600, { int: true }),
        // what the chart says about the SID besides its name (Frankfurt's SID table): a mark and how much the chart prefers it
        ...(o.flag ? { flag: text(o.flag, `${cw}.flag`, { max: 2 }) } : {}),
        ...(o.tier ? { tier: text(o.tier, `${cw}.tier`, { max: 12, re: /^[a-z]{1,12}$/ }) } : {}),
      };
    })
  );
  // which gates an airline is given (see gateToken), the Super-Heavy stands, the piers of the south apron, the frequencies the
  // chart publishes per station - all optional, a profile without them draws from `stands` and shows Aurora's frequencies
  const G = object(r.gates ?? {}, 'gates');
  const airlines = record(G.airlines ?? {}, 'gates.airlines', 400, (k, w) => text(k, w, { max: 3, re: /^[A-Z0-9]{2,3}$/, upper: true }), (v, w) => {
    const o = object(v, w);
    const gates = uniq(list(o.gates, `${w}.gates`, 60, gateToken));
    if (gates.length === 0) bad(`${w}.gates`, 'at least one gate');
    return { name: text(o.name ?? '', `${w}.name`, { max: 40, empty: true }), gates };
  });
  const gates = {
    ...(Object.keys(airlines).length ? { airlines } : {}),
    ...(G.superHeavy?.length ? { superHeavy: uniq(list(G.superHeavy, 'gates.superHeavy', 300, stand)) } : {}),
    ...(G.apronSouth?.length ? { apronSouth: uniq(list(G.apronSouth, 'gates.apronSouth', 10, (x, w) => text(x, w, { max: 3, re: /^[A-Z]{1,3}$/, upper: true }))) } : {}),
  };
  const frequencies = record(r.frequencies ?? {}, 'frequencies', 100, (k, w) => station(k, w), (v, w) => text(v, w, { max: 7, re: /^\d{3}\.\d{3}$/ }));
  // where aircraft park: the gate of a strip is read from a position and drawn from this list (server.js, stands.js)
  const stands = list(r.stands ?? [], 'stands', MAX_STANDS, (s, w) => {
    const o = object(s, w);
    return { id: text(o.id, `${w}.id`, { max: 8, re: STAND_ID, upper: true }), lat: num(o.lat, `${w}.lat`, -90, 90), lon: num(o.lon, `${w}.lon`, -180, 180) };
  });

  const profile = {
    schema: 1,
    icao,
    name: text(r.name ?? icao, 'name', { max: 80 }),
    city: text(r.city ?? '', 'city', { max: 60, empty: true }),
    country: text(r.country ?? '', 'country', { max: 2, re: /^[A-Z]{2}$/, upper: true, empty: true }),
    timezone: timezone(r.timezone ?? 'UTC'),
    reference: { lat: num(ref.lat, 'reference.lat', -90, 90), lon: num(ref.lon, 'reference.lon', -180, 180) },
    elevationFt: num(r.elevationFt, 'elevationFt', -1500, 15000),
    magneticDeclinationDeg: num(r.magneticDeclinationDeg ?? 0, 'magneticDeclinationDeg', -180, 180),
    transitionAltitudeFt: num(r.transitionAltitudeFt ?? 5000, 'transitionAltitudeFt', 0, 30000),
    metarIcao: text(r.metarIcao ?? icao, 'metarIcao', { max: 4, re: /^[A-Z]{4}$/, upper: true }),
    stationPrefixes: uniq([icao, ...list(r.stationPrefixes ?? [], 'stationPrefixes', 8, (x, w) => text(x, w, { max: 4, re: /^[A-Z0-9]{2,4}$/, upper: true }))]),

    runways: {
      defaultConfig,
      configs,
      independent: uniq(list(R.independent ?? [], 'runways.independent', 6, runway)),
      headings: list(R.headings ?? [], 'runways.headings', 40, (h, w) => {
        const o = object(h, w);
        return { runway: runway(o.runway, `${w}.runway`), deg: num(o.deg, `${w}.deg`, 0, 360) };
      }),
      tailwindWatch: watch && {
        runway: runway(watch.runway, 'runways.tailwindWatch.runway'),
        cautionKt: num(watch.cautionKt, 'runways.tailwindWatch.cautionKt', 0, 60),
        limitKt: num(watch.limitKt, 'runways.tailwindWatch.limitKt', 0, 60),
      },
      restricted: restricted && {
        runways: uniq(list(restricted.runways ?? [], 'runways.restricted.runways', 6, runway)),
        typePrefixes: uniq(list(restricted.typePrefixes ?? [], 'runways.restricted.typePrefixes', 30, (x, w) => text(x, w, { max: 4, re: /^[A-Z0-9]{1,4}$/, upper: true }))),
        vfr: restricted.vfr === true,
      },
    },

    goAround: {
      altitude: GA.altitude == null ? null : num(GA.altitude, 'goAround.altitude', 0, 20000, { int: true }),
      waypoints: record(GA.waypoints ?? {}, 'goAround.waypoints', 24, (k, w) => runway(k, w), label),
      sectors: record(GA.sectors ?? {}, 'goAround.sectors', 24, (k, w) => runway(k, w), station),
      secondary: GA.secondary ? station(GA.secondary, 'goAround.secondary') : '',
      arrival: GA.arrival ? station(GA.arrival, 'goAround.arrival') : '',
      fallback: uniq(list(GA.fallback ?? [], 'goAround.fallback', 6, station)),
    },

    vfr: {
      reportingPoints: uniq(list(V.reportingPoints ?? [], 'vfr.reportingPoints', 12, (x, w) => text(x, w, { max: 12, re: /^[A-Z0-9 ]{1,12}$/, upper: true }))),
      clearedAltitude: V.clearedAltitude == null ? null : num(V.clearedAltitude, 'vfr.clearedAltitude', 0, 999, { int: true }),
    },
    approachTypes: uniq(list(r.approachTypes ?? GENERIC_APPROACH_TYPES, 'approachTypes', 20, (x, w) => text(x, w, { max: 12, re: /^[A-Z0-9 ]{1,12}$/, upper: true }))),

    taxi: {
      // no letters = every letter (the intersection field must not end up matching nothing)
      letters: letters.length ? letters : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
      outStands: uniq(list(T.outStands ?? [], 'taxi.outStands', 300, stand)),
    },
    pushback: {
      baa: uniq(list(P.baa ?? [], 'pushback.baa', 20, (x, w) => num(x, w, 1, 99, { int: true }))),
      facings: uniq(list(P.facings ?? ['North', 'South', 'East', 'West'], 'pushback.facings', 8, (x, w) => text(x, w, { max: 12 }))),
    },

    ...(Object.keys(gates).length ? { gates } : {}),
    ...(Object.keys(frequencies).length ? { frequencies } : {}),
    ...(stands.length ? { stands } : {}), // absent when empty, like meta.skipped: the shipped profiles stay as they are
    seats: buildSeats(r.seats),
    procedures: {
      // the SID designator rules of the Frankfurt chart exist for Frankfurt only
      sidRules: icao === 'EDDF' && PR.sidRules === 'eddf' ? 'eddf' : '',
      starTransitions: uniq(list(PR.starTransitions ?? [], 'procedures.starTransitions', 200, (x, w) => text(x, w, { max: 7, re: /^[A-Z0-9]{2,7}$/, upper: true }))),
      ...(Object.keys(sidTable).length ? { sidTable } : {}),
    },

    meta: {
      source: text(M.source ?? 'manual', 'meta.source', { max: 20 }),
      unverified: uniq(list(M.unverified ?? [], 'meta.unverified', 80, (x, w) => text(x, w, { max: 60, re: /^[A-Za-z0-9_.[\]]{1,60}$/ }))),
      ...(skipped.length ? { skipped } : {}),
    },
  };
  const runwaysOfConfigs = new Set(configs.flatMap((c) => c.runways));
  for (const field of ['waypoints', 'sectors']) {
    for (const rwy of Object.keys(profile.goAround[field])) {
      if (!runwaysOfConfigs.has(rwy)) bad(`goAround.${field}.${rwy}`, 'no configuration has this runway');
    }
  }
  for (const [waypoint, cells] of Object.entries(sidTable)) {
    cells.forEach((cell, i) => cell.runways.forEach((rwy) => runwaysOfConfigs.has(rwy) || bad(`procedures.sidTable.${waypoint}[${i}].runways`, `no configuration has runway ${rwy}`)));
  }
  if (new Set(stands.map((s) => s.id)).size !== stands.length) bad('stands', 'a stand name may only be used once');
  const far = stands.find((s) => distanceNm(s, profile.reference) > STAND_RANGE_NM);
  if (far) bad('stands', `${far.id} is more than ${STAND_RANGE_NM} NM from the airport position`);
  if (JSON.stringify(profile).length > MAX_BYTES) bad('profile', 'too large');
  return profile;
}

// { ok, profile } or { ok: false, error } - never throws on bad input
function sanitize(raw) {
  try {
    if (raw == null || typeof raw !== 'object') return { ok: false, error: 'profile: object expected' };
    if (JSON.stringify(raw).length > MAX_BYTES) return { ok: false, error: 'profile: too large' };
    return { ok: true, profile: build(raw) };
  } catch (err) {
    if (err instanceof Problem) return { ok: false, error: err.message };
    throw err;
  }
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// file: where the airport chosen in the settings is kept (next to the profiles file - an exe swap leaves it);
// dir: the shipped profiles (airports/*.json); icao: AIRPORT_ICAO, starts with that shipped airport.
function createAirportStore({ file, dir, icao }) {
  const events = new EventEmitter();
  const fromLibrary = (code) => {
    try {
      const result = sanitize(readJson(path.join(dir, `${String(code).toUpperCase()}.json`)));
      return result.ok ? result.profile : null;
    } catch {
      return null;
    }
  };
  let saved = null;
  try {
    const result = sanitize(readJson(file));
    if (result.ok) saved = result.profile;
    else console.warn(`[airport] ${file} ignored: ${result.error}`);
  } catch {
    // no file yet: the shipped default
  }
  let active = (icao && fromLibrary(icao)) || saved || fromLibrary('EDDF');
  if (!active) throw new Error(`No airport profile found (${path.join(dir, 'EDDF.json')} is missing)`);

  const revOf = (p) => crypto.createHash('sha1').update(JSON.stringify(p)).digest('hex').slice(0, 10);
  let rev = revOf(active);

  function activate(profile, persist) {
    if (persist) {
      try {
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(profile, null, 1));
        fs.renameSync(tmp, file);
      } catch (err) {
        return { ok: false, error: `File not writable: ${err.message}` };
      }
    }
    active = profile;
    rev = revOf(profile);
    events.emit('change', active);
    return { ok: true, profile: active, rev };
  }

  return {
    get: () => active,
    rev: () => rev,
    on: (name, fn) => events.on(name, fn),
    // the settings editor / an imported file / the autofill: checked, stored, announced
    set(raw) {
      const result = sanitize(raw);
      return result.ok ? activate(result.profile, true) : result;
    },
    // a shipped profile becomes the active one
    use(code) {
      const profile = fromLibrary(code);
      return profile ? activate(profile, true) : { ok: false, error: `No shipped profile for ${String(code).toUpperCase()}` };
    },
    reset() {
      try {
        fs.rmSync(file, { force: true });
      } catch {
        // nothing saved to remove
      }
      const profile = fromLibrary('EDDF');
      return profile ? activate(profile, false) : { ok: false, error: 'airports/EDDF.json is missing' };
    },
    library() {
      let names = [];
      try {
        names = fs.readdirSync(dir).filter((n) => /^[A-Z]{4}\.json$/.test(n));
      } catch {
        // no directory: no library
      }
      return names
        .map((n) => fromLibrary(n.slice(0, 4)))
        .filter(Boolean)
        .map((p) => ({ icao: p.icao, name: p.name, city: p.city, country: p.country, source: p.meta.source, unverified: p.meta.unverified.length, incomplete: Boolean(p.meta.skipped) }));
    },
  };
}

module.exports = { sanitize, createAirportStore, genericSeats, GENERIC_APPROACH_TYPES, MAX_BYTES };

// `node src/airportProfile.js` - the shipped profiles pass unchanged, bad input is refused, the store keeps its word.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const dir = path.join(__dirname, '..', '..', 'airports');
  const eddf = readJson(path.join(dir, 'EDDF.json'));
  const genericProfile = (extra) => ({
    schema: 1, icao: 'EDDM', reference: { lat: 48.35, lon: 11.78 }, elevationFt: 1486, runways: { configs: [{ id: '26', runways: ['26L', '26R'] }] }, ...extra,
  });

  // Frankfurt comes through exactly as written (plus the empty meta block)
  const ok = sanitize(eddf);
  assert.equal(ok.ok, true, ok.error);
  assert.deepEqual(ok.profile, { ...eddf, meta: { source: 'manual', unverified: [] } }, 'sanitizing must not change EDDF');
  assert.deepEqual(sanitize(ok.profile).profile, ok.profile, 'idempotent');

  const refused = (mutate, part) => {
    const copy = structuredClone(eddf);
    mutate(copy);
    const result = sanitize(copy);
    assert.equal(result.ok, false, `${part} should be refused`);
    assert.ok(result.error.includes(part), `${result.error} should name ${part}`);
  };
  refused((p) => (p.icao = 'EDD'), 'icao');
  refused((p) => (p.icao = 'ed1f'), 'icao');
  refused((p) => (p.schema = 2), 'schema');
  refused((p) => (p.timezone = 'Mars/Olympus'), 'timezone');
  refused((p) => (p.reference.lat = 91), 'reference.lat');
  refused((p) => (p.runways.configs[0].runways = ['25X']), 'runways.configs[0].runways[0]');
  refused((p) => (p.runways.configs[0].centerRunway = '09'), 'centerRunway');
  refused((p) => (p.runways.configs[1].id = '25'), 'exists twice');
  refused((p) => (p.runways.defaultConfig = '99'), 'defaultConfig');
  refused((p) => (p.taxi.letters = ['M', ']|(x']), 'taxi.letters[1]'); // would break the intersection regex
  refused((p) => (p.taxi.outStands = ['V1-9999']), 'taxi.outStands[0]');
  refused((p) => p.seats.groups.pop(), 'seats.groups');
  refused((p) => (p.seats.groups[1].positions = ['Delivery']), 'only be used once');
  refused((p) => (p.seats.callsignRules[0].position = 'Nowhere'), 'seats.callsignRules[0].position');
  refused((p) => (p.goAround.sectors['09L'] = 'EDDF_N_APP'), 'no configuration has this runway');
  refused((p) => (p.goAround.fallback = ['not a station']), 'goAround.fallback[0]');
  assert.equal(sanitize(null).ok, false);
  assert.equal(sanitize([]).ok, false);
  assert.equal(sanitize(JSON.parse('{"__proto__": {"x": 1}, "schema": 1}')).ok, false);
  const poisoned = structuredClone(eddf);
  poisoned.goAround.waypoints = JSON.parse('{"__proto__": "CHA"}');
  assert.equal(sanitize(poisoned).ok, false, 'a __proto__ key is no runway');
  assert.equal(({}).CHA, undefined);
  const huge = structuredClone(eddf);
  huge.name = 'x'.repeat(MAX_BYTES);
  assert.equal(sanitize(huge).ok, false, 'too large');

  // a minimal hand-written profile gets sensible defaults
  const small = sanitize({
    schema: 1, icao: 'edxx', reference: { lat: 50, lon: 8 }, elevationFt: 100,
    runways: { configs: [{ id: '09', runways: ['09', '09'] }] },
  });
  assert.equal(small.ok, true, small.error);
  assert.deepEqual(
    [small.profile.icao, small.profile.timezone, small.profile.runways.defaultConfig, small.profile.runways.configs[0].runways, small.profile.stationPrefixes, small.profile.taxi.letters.length],
    ['EDXX', 'UTC', '09', ['09'], ['EDXX'], 26]
  );
  assert.deepEqual(small.profile.seats, genericSeats(), 'no seats: the generic ones');
  assert.equal(small.profile.procedures.sidRules, '');
  assert.equal(sanitize({ ...eddf, icao: 'EDDM' }).profile.procedures.sidRules, '', 'the Frankfurt SID rules stay with Frankfurt');
  assert.equal(sanitize(genericProfile({ seats: genericSeats() })).ok, true);
  // a new airport's seats know IVAO's slice callsigns (first matching rule wins, as in frontend atcPositions.js)
  const seatOf = (cs) => genericSeats().callsignRules.find((r) => (r.end ? cs.endsWith(r.end) : r.has.some((h) => cs.includes(h))))?.position;
  assert.deepEqual(
    ['EDDM_A_APP', 'EDDM_D_APP', 'EDDM_APP', 'EDDM_N_APP', 'EDDM_ARR', 'EDDM_TWR', 'EDDM_DEL'].map(seatOf),
    ['Arrival', 'Departure', 'Approach', 'Approach', 'Arrival', 'Tower', 'Delivery']
  );

  // the wizard steps nobody did: kept as a list, absent when there are none (so EDDF stays as it was)
  assert.equal('skipped' in ok.profile.meta, false);
  const incomplete = sanitize(genericProfile({ meta: { source: 'autofill', unverified: ['seats'], skipped: ['go-around', 'vfr', 'vfr'] } }));
  assert.deepEqual([incomplete.profile.meta.skipped, incomplete.profile.meta.unverified], [['go-around', 'vfr'], ['seats']]);
  assert.equal('skipped' in sanitize(genericProfile({ meta: { skipped: [] } })).profile.meta, false, 'an empty list is no list');
  for (const junk of [['Go Around'], ['x'.repeat(21)], [7], 'vfr', Array.from({ length: 13 }, (_, i) => `step-${i}`)]) {
    assert.equal(sanitize(genericProfile({ meta: { skipped: junk } })).ok, false, `meta.skipped ${JSON.stringify(junk)}`);
  }

  // Frankfurt's own data (stands, gate preferences, frequencies, SIDs) is in its shipped profile like any airport's
  assert.equal(ok.profile.stands.length, 253);
  assert.equal(Object.keys(ok.profile.gates.airlines).length, 94);
  assert.equal(Object.keys(ok.profile.procedures.sidTable).length, 10);
  assert.equal(ok.profile.frequencies.EDDF_TWR, '119.905');
  assert.deepEqual(ok.profile.gates.apronSouth, ['H', 'J']);
  // gates, frequencies and SIDs: kept when valid, absent when empty, every field checked
  const bare = sanitize(genericProfile({}));
  assert.equal('stands' in bare.profile || 'gates' in bare.profile || 'frequencies' in bare.profile || 'sidTable' in bare.profile.procedures, false);
  const withGates = sanitize(genericProfile({
    gates: { airlines: { dlh: { name: 'Lufthansa', gates: ['a15-25', 'h10/s', 'V9/r', 'H', 'a15-25'] } }, superHeavy: ['a54-66'], apronSouth: ['h'] },
    frequencies: { eddm_twr: '118.700' },
    procedures: { sidTable: { ANEKI: [{ designator: 'L', counter: '2', runways: ['26L'], climb: 40, flag: '*', tier: 'preferred' }] } },
  }));
  assert.equal(withGates.ok, true, withGates.error);
  assert.deepEqual(withGates.profile.gates, { airlines: { DLH: { name: 'Lufthansa', gates: ['A15-25', 'H10/S', 'V9/R', 'H'] } }, superHeavy: ['A54-66'], apronSouth: ['H'] });
  assert.equal(withGates.profile.frequencies.EDDM_TWR, '118.700');
  assert.deepEqual(withGates.profile.procedures.sidTable.ANEKI[0], { designator: 'L', counter: '2', runways: ['26L'], climb: 40, flag: '*', tier: 'preferred' });
  assert.deepEqual(sanitize(withGates.profile).profile, withGates.profile, 'idempotent');
  const refusedGate = (extra, part) => {
    const result = sanitize(genericProfile(extra));
    assert.equal(result.ok, false, `${part} should be refused`);
    assert.ok(result.error.includes(part), `${result.error} should name ${part}`);
  };
  const airline = (gates) => ({ gates: { airlines: { DLH: { gates } } } });
  refusedGate(airline([]), 'at least one gate');
  refusedGate(airline(['A15-25/X']), 'gates.airlines.DLH.gates[0]');
  refusedGate(airline(['A25-15']), 'sensible range');
  refusedGate(airline(['A1-500']), 'sensible range');
  refusedGate(airline(['A;1']), 'gates.airlines.DLH.gates[0]');
  refusedGate({ gates: { airlines: { 'D': { gates: ['A1'] } } } }, 'gates.airlines');
  refusedGate({ gates: { airlines: JSON.parse('{"__proto__": {"gates": ["A1"]}}') } }, 'gates.airlines');
  refusedGate({ frequencies: { EDDM_TWR: '118.7' } }, 'frequencies.EDDM_TWR');
  refusedGate({ gates: { apronSouth: ['1'] } }, 'gates.apronSouth');
  // SIDs and stands: kept when valid, absent when empty, every field checked
  const withTables = sanitize(genericProfile({
    procedures: { sidTable: { aneki: [{ designator: 'l', counter: 2, runways: ['26L', '26L'], climb: 40 }, { designator: 'N', counter: '1', runways: ['26R'] }] } },
    stands: [{ id: 'a12', lat: 48.351, lon: 11.781 }, { id: '101', lat: 48.352, lon: 11.782 }],
  }));
  assert.equal(withTables.ok, true, withTables.error);
  assert.deepEqual(withTables.profile.procedures.sidTable, { ANEKI: [{ designator: 'L', counter: '2', runways: ['26L'], climb: 40 }, { designator: 'N', counter: '1', runways: ['26R'], climb: null }] });
  assert.deepEqual(withTables.profile.stands.map((s) => s.id), ['A12', '101']);
  assert.deepEqual(sanitize(withTables.profile).profile, withTables.profile, 'idempotent');
  const refusedWith = (extra, part) => {
    const result = sanitize(genericProfile(extra));
    assert.equal(result.ok, false, `${part} should be refused`);
    assert.ok(result.error.includes(part), `${result.error} should name ${part}`);
  };
  const cell = (c) => ({ procedures: { sidTable: { ANEKI: [{ designator: 'L', counter: '2', runways: ['26L'], ...c }] } } });
  refusedWith(cell({ runways: ['08L'] }), 'no configuration has runway 08L');
  refusedWith(cell({ runways: [] }), 'at least one runway');
  refusedWith(cell({ designator: '9' }), 'designator');
  refusedWith(cell({ counter: 'x' }), 'counter');
  refusedWith(cell({ climb: 5 }), 'climb');
  refusedWith({ procedures: { sidTable: JSON.parse('{"__proto__": []}') } }, 'procedures.sidTable');
  refusedWith({ procedures: { sidTable: { 'A B': [] } } }, 'procedures.sidTable');
  refusedWith({ stands: [{ id: 'A12', lat: 48.35, lon: 11.78 }, { id: 'a12', lat: 48.36, lon: 11.78 }] }, 'only be used once');
  refusedWith({ stands: [{ id: 'A12', lat: 49.5, lon: 11.78 }] }, 'more than 12 NM');
  refusedWith({ stands: [{ id: 'A;12', lat: 48.35, lon: 11.78 }] }, 'stands[0].id');
  refusedWith({ stands: [{ id: 'A12', lat: 'x', lon: 11.78 }] }, 'stands[0].lat');
  refusedWith({ stands: Array.from({ length: 801 }, (_, i) => ({ id: `S${i}`, lat: 48.35, lon: 11.78 })) }, 'more than 800');

  // the store
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-airport-'));
  try {
    const file = path.join(tmp, 'airport.json');
    const store = createAirportStore({ file, dir });
    assert.equal(store.get().icao, 'EDDF', 'default: Frankfurt');
    assert.ok(store.library().some((a) => a.icao === 'EDDF'), 'the library lists the shipped profiles');
    const seen = [];
    store.on('change', (p) => seen.push(p.icao));
    const before = store.rev();
    assert.equal(store.set(genericProfile()).ok, true);
    assert.deepEqual(seen, ['EDDM']);
    assert.notEqual(store.rev(), before, 'the revision follows the profile');
    assert.equal(createAirportStore({ file, dir }).get().icao, 'EDDM', 'a restart keeps the chosen airport');
    assert.equal(createAirportStore({ file, dir, icao: 'EDDF' }).get().icao, 'EDDF', 'AIRPORT_ICAO wins');
    assert.equal(store.set({ schema: 1 }).ok, false);
    assert.equal(store.get().icao, 'EDDM', 'a refused profile changes nothing');
    assert.equal(store.use('EDDF').ok, true);
    assert.equal(store.use('XXXX').ok, false);
    assert.equal(store.reset().ok, true);
    assert.equal(fs.existsSync(file), false, 'reset removes the saved profile');
    fs.writeFileSync(file, '{ not json');
    assert.equal(createAirportStore({ file, dir }).get().icao, 'EDDF', 'a broken file is not fatal');
    const unwritable = createAirportStore({ file: path.join(tmp, 'no-such-dir', 'airport.json'), dir });
    assert.equal(unwritable.set(genericProfile()).ok, false);
    assert.equal(unwritable.get().icao, 'EDDF', 'and changes nothing');
    assert.throws(() => createAirportStore({ file, dir: path.join(tmp, 'empty') }), /No airport profile/);
    console.log('airportProfile: ok');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
