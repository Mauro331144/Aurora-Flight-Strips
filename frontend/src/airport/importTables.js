// What the setup wizard takes from a file or from OpenStreetMap, as pure functions: the SID table (a row looks like
// "ANEKI2L;25C 25L;4000") and the stands ("A12;48.3512;11.7861"). Nothing throws: every function answers with the new value
// plus what was left out and why, so a bad line in a big file costs that line and not the file.
import { distanceNm } from '../utils/geo.js';
import { t } from '../i18n/index.js';

// the limits of the profile (backend/src/airportProfile.js, backend/src/stands.js)
export const STAND_ID = /^[A-Z0-9][A-Z0-9 ._/-]{0,7}$/;
export const MAX_STANDS = 800;
export const STAND_RANGE_NM = 12;
const MAX_WAYPOINTS = 300;
const MAX_CELLS = 12;
const RUNWAY = /^\d{2}[LCR]?$/;

const clean = (s) => String(s ?? '').trim();
const uniq = (items) => [...new Set(items)];

// ---- SIDs ------------------------------------------------------------------------------------------------------

// ANEKI2L = the waypoint ANEKI, counter 2, designator L: 3-7 letters/digits, 1-2 digits, 1-2 letters
export function parseSidName(raw) {
  const m = /^([A-Z0-9]{3,7}?)(\d{1,2})([A-Z]{1,2})$/.exec(clean(raw).toUpperCase());
  return m ? { waypoint: m[1], counter: m[2], designator: m[3] } : null;
}

// the initial climb in hundreds of feet - typed as feet (4000), as a level (FL070) or already in hundreds (40); empty = none
export function parseClimb(raw) {
  const s = clean(raw).toUpperCase().replace(/\s|FT$/g, '');
  if (!s) return { climb: null };
  const level = /^FL(\d{2,3})$/.exec(s);
  const n = level ? Number(level[1]) : Number(s);
  const hundreds = !level && n >= 1000 ? n / 100 : n; // feet count in steps of 100 - 4050 is a typo, not 4100
  return Number.isInteger(hundreds) && hundreds >= 10 && hundreds <= 600 ? { climb: hundreds } : { error: t('The climb is a height like 4000 or FL070.') };
}

// the table as a list, sorted: [{ name: 'ANEKI2L', runways: ['25C'], climb: 40 | null }]
export const sidList = (table = {}) =>
  Object.entries(table)
    .flatMap(([waypoint, cells]) => cells.map((c) => ({ name: `${waypoint}${c.counter}${c.designator}`, runways: c.runways, climb: c.climb ?? null })))
    .sort((a, b) => a.name.localeCompare(b.name));

// One SID in, or replaced when the name is there already: { table } | { error }. `known` = the runways of the airport.
export function addSid(table, { name, runways, climb = null }, known) {
  const sid = parseSidName(name);
  if (!sid) return { error: t('A SID name is a waypoint, a number and a letter, like ANEKI2L.') };
  const chosen = uniq(runways ?? []);
  if (!chosen.length) return { error: t('Choose at least one runway.') };
  const unknown = chosen.find((r) => !known.includes(r));
  if (unknown) return { error: t('Runway {runway} is not one of this airport\'s runways.', { runway: unknown }) };
  const others = (table[sid.waypoint] ?? []).filter((c) => !(c.counter === sid.counter && c.designator === sid.designator));
  if (others.length >= MAX_CELLS) return { error: t('A waypoint has at most {max} SIDs.', { max: MAX_CELLS }) };
  if (!(sid.waypoint in table) && Object.keys(table).length >= MAX_WAYPOINTS) return { error: t('At most {max} waypoints.', { max: MAX_WAYPOINTS }) };
  return { table: { ...table, [sid.waypoint]: [...others, { designator: sid.designator, counter: sid.counter, runways: chosen, climb }] } };
}

export function removeSid(table, name) {
  const sid = parseSidName(name);
  if (!sid) return table;
  const { [sid.waypoint]: cells = [], ...rest } = table;
  const left = cells.filter((c) => !(c.counter === sid.counter && c.designator === sid.designator));
  return left.length ? { ...rest, [sid.waypoint]: left } : rest;
}

// A file's SIDs in: the same name twice in one file adds up its runways; a name the table has already is replaced.
// -> { table, added, changed, problems }
export function mergeSids(table, rows, known) {
  const byName = new Map();
  for (const row of rows) {
    const name = clean(row.name).toUpperCase();
    const before = byName.get(name);
    byName.set(name, { name, runways: uniq([...(before?.runways ?? []), ...row.runways]), climb: row.climb ?? before?.climb ?? null });
  }
  let next = table;
  let added = 0;
  let changed = 0;
  const problems = [];
  for (const row of byName.values()) {
    const existed = sidList(next).some((s) => s.name === row.name);
    const result = addSid(next, row, known);
    if (result.error) problems.push(`${row.name}: ${result.error}`);
    else {
      next = result.table;
      if (existed) changed += 1;
      else added += 1;
    }
  }
  return { table: next, added, changed, problems };
}

const runwaysOf = (raw) => uniq(String(raw ?? '').toUpperCase().split(/[\s/+|,]+/).filter(Boolean));

// A file as rows: JSON (the profile's own table by waypoint, or a list of { sid, runways, climb }) or lines of text
// "name;runways;climb" separated by ; or tab or comma (a header line, empty lines and # lines are ignored).
// -> { rows: [{ name, runways, climb }], problems }
export function parseSids(text) {
  const source = clean(text);
  const problems = [];
  const rows = [];
  const take = (name, runways, climbRaw, where) => {
    const rwy = (Array.isArray(runways) ? runways.map((r) => String(r).toUpperCase()) : runwaysOf(runways)).filter(Boolean);
    const bad = rwy.find((r) => !RUNWAY.test(r));
    const climb = parseClimb(climbRaw);
    if (!parseSidName(name)) problems.push(`${where}: ${t('"{name}" is no SID name.', { name: clean(name).slice(0, 20) })}`);
    else if (bad) problems.push(`${where}: ${t('"{runway}" is no runway.', { runway: String(bad).slice(0, 8) })}`);
    else if (climb.error) problems.push(`${where}: ${climb.error}`);
    else rows.push({ name: clean(name).toUpperCase(), runways: rwy, climb: climb.climb });
  };
  if (source.startsWith('{') || source.startsWith('[')) {
    let json;
    try {
      json = JSON.parse(source);
    } catch {
      return { rows, problems: [t('This is not a valid JSON file.')] };
    }
    if (Array.isArray(json)) json.forEach((x, i) => take(x?.sid ?? x?.name, x?.runways, x?.climb, `#${i + 1}`));
    else {
      const table = json?.procedures?.sidTable ?? json?.sidTable ?? json;
      for (const [waypoint, cells] of Object.entries(table ?? {})) {
        if (!Array.isArray(cells)) continue;
        cells.forEach((c) => take(`${waypoint}${c?.counter}${c?.designator}`, c?.runways, c?.climb == null ? '' : c.climb, waypoint));
      }
    }
    return { rows, problems };
  }
  const delimiter = /[;\t]/.test(source) ? /[;\t]/ : ',';
  source.split(/\r?\n/).forEach((line, i) => {
    if (!clean(line) || clean(line).startsWith('#')) return;
    const [name, runways, climb] = line.split(delimiter).map(clean);
    if (i === 0 && /^(sid|name|procedure)$/i.test(name)) return;
    take(name, runways, climb, t('Line {n}', { n: i + 1 }));
  });
  return { rows, problems };
}

// ---- stands ----------------------------------------------------------------------------------------------------

// A file as stands: JSON (a list, or { stands: [...] } / a whole profile; each { id, lat, lon }) or lines "id;lat;lon"
// (; or tab: a decimal comma is fine; comma: decimal points only). `reference` = the airport position: a stand further
// away than the profile allows is a typo and is left out. -> { stands: [{ id, lat, lon }], problems }
export function parseStands(text, reference) {
  const source = clean(text);
  const problems = [];
  const stands = [];
  const seen = new Set();
  const far = (lat, lon) => reference && (reference.lat !== 0 || reference.lon !== 0) && distanceNm(reference.lat, reference.lon, lat, lon) > STAND_RANGE_NM;
  const take = (rawId, rawLat, rawLon, where) => {
    const id = clean(rawId).toUpperCase();
    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (!STAND_ID.test(id)) problems.push(`${where}: ${t('"{name}" is no stand name.', { name: clean(rawId).slice(0, 20) })}`);
    else if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || clean(rawLat) === '' || clean(rawLon) === '') problems.push(`${where}: ${t('The position of {id} is missing or wrong.', { id })}`);
    else if (far(lat, lon)) problems.push(`${where}: ${t('{id} is more than {nm} NM from the airport - left out.', { id, nm: STAND_RANGE_NM })}`);
    else if (seen.has(id)) problems.push(`${where}: ${t('{id} is in the file twice - the first one counts.', { id })}`);
    else if (stands.length >= MAX_STANDS) problems.push(t('At most {max} stands - the rest is left out.', { max: MAX_STANDS }));
    else {
      seen.add(id);
      stands.push({ id, lat, lon });
    }
  };
  if (source.startsWith('{') || source.startsWith('[')) {
    let json;
    try {
      json = JSON.parse(source);
    } catch {
      return { stands, problems: [t('This is not a valid JSON file.')] };
    }
    const list = Array.isArray(json) ? json : Array.isArray(json?.stands) ? json.stands : [];
    list.forEach((x, i) => take(x?.id ?? x?.ref ?? x?.name ?? x?.stand, x?.lat ?? x?.latitude, x?.lon ?? x?.lng ?? x?.long ?? x?.longitude, `#${i + 1}`));
    return { stands, problems: [...new Set(problems)] };
  }
  const delimiter = /[;\t]/.test(source) ? /[;\t]/ : ',';
  const number = (x) => (delimiter === ',' ? clean(x) : clean(x).replace(',', '.'));
  source.split(/\r?\n/).forEach((line, i) => {
    if (!clean(line) || clean(line).startsWith('#')) return;
    const [id, lat, lon] = line.split(delimiter).map(clean);
    if (i === 0 && !Number.isFinite(Number(number(lat)))) return; // a header line
    take(id, number(lat), number(lon), t('Line {n}', { n: i + 1 }));
  });
  return { stands, problems: [...new Set(problems)] };
}

// Stands in: by name; a stand the list has already keeps its position unless `overwrite`. -> { stands, added, changed }
export function mergeStands(current, incoming, { overwrite = false } = {}) {
  const byId = new Map(current.map((s) => [s.id, s]));
  let added = 0;
  let changed = 0;
  for (const s of incoming) {
    if (byId.has(s.id)) {
      if (overwrite && (byId.get(s.id).lat !== s.lat || byId.get(s.id).lon !== s.lon)) {
        byId.set(s.id, s);
        changed += 1;
      }
    } else if (byId.size < MAX_STANDS) {
      byId.set(s.id, s);
      added += 1;
    }
  }
  return { stands: [...byId.values()], added, changed };
}

// ---- airline gate preferences ----------------------------------------------------------------------------------

// = backend/src/airportProfile.js gateToken: a stand "J6", a block "A15-25" or a pier "H", marked /S /N /R
const GATE = /^(?:[A-Z]{0,3}\d{1,4}[A-Z]?(?:-\d{1,4})?|[A-Z]{1,3})(?:\/[SNR])?$/;
export const MAX_AIRLINES = 400;

function gateProblem(token) {
  if (!GATE.test(token)) return t('"{gate}" is no gate.', { gate: token.slice(0, 20) });
  const range = /(\d+)-(\d+)(?:\/[SNR])?$/.exec(token);
  if (range && !(Number(range[1]) < Number(range[2]) && Number(range[2]) - Number(range[1]) < 300)) return t('"{gate}" is not a sensible block.', { gate: token });
  return '';
}

// Lines "DLH Lufthansa: A15-25, B20, H10/S, V106-270/R" (the name is optional; gates are separated by comma, space or ;)
// -> { airlines: { DLH: { name, gates } }, problems }. A line twice: the last one counts.
export function parseAirlineGates(text) {
  const airlines = {};
  const problems = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = clean(raw);
    if (!line || line.startsWith('#')) return;
    const where = t('Line {n}', { n: i + 1 });
    const m = /^([A-Za-z0-9]{2,3})(?:\s+([^:]*?))?\s*:\s*(.+)$/.exec(line);
    if (!m) return void problems.push(`${where}: ${t('Write it like DLH Lufthansa: A15-25, B20')}`);
    const gates = uniq(m[3].toUpperCase().split(/[\s,;]+/).filter(Boolean));
    const wrong = gates.map(gateProblem).find(Boolean);
    if (wrong) return void problems.push(`${where}: ${wrong}`);
    if (Object.keys(airlines).length >= MAX_AIRLINES && !airlines[m[1].toUpperCase()]) return void problems.push(t('At most {max} airlines - the rest is left out.', { max: MAX_AIRLINES }));
    airlines[m[1].toUpperCase()] = { name: clean(m[2]).slice(0, 40), gates };
    return undefined;
  });
  return { airlines, problems };
}

// the profile's airlines as the lines parseAirlineGates reads, sorted by code
export const airlineGatesText = (airlines = {}) =>
  Object.entries(airlines)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, a]) => `${code}${a.name ? ` ${a.name}` : ''}: ${a.gates.join(', ')}`)
    .join('\n');
