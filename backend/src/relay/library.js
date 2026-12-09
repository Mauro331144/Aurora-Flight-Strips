// The shared airport library of the relay (README "Airport library"): an airport somebody set up once is there for
// everybody who comes next. A record is the profile (airportProfile.js) plus revision, status and who - the shipped
// profiles (airports/*.json) are the "verified" part (revision 0), everything people publish is "community".
//
// Who may change what is the owner's rule: a change of single values is live at once - a SID designator counted up
// with the AIRAC, a station, a reporting point, an altitude, a stand added or renamed. What deletes or rebuilds
// waits for the owner: a removed stand/SID/seat/runway, other runway configurations or seats, an airport moved
// somewhere else, more than 30 % of the entries replaced at once - and every change of a verified profile.
// Until he decides, everybody else keeps the previous revision (the submitter's own connector keeps his copy).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sanitize, GENERIC_APPROACH_TYPES } = require('../airportProfile');

const MAX_AIRPORTS = 2000;
const MAX_PENDING = 20;
const MAX_PENDING_PER_AIRPORT = 3;
const PENDING_DAYS = 30;
const KEEP_REVISIONS = 20;
const MOVED_NM = 1.5; // a reference point further away is another airport position
const NEAR_NM = 10; // how far from where the airport list has it a new airport may be placed
const HEADING_TOLERANCE = 20; // degrees between a runway's heading and its number times ten
const LARGE_SHARE = 0.3;
const LIST_CACHE_MS = 10000;

// What nobody set in a profile is the sanitizer's default list - filling it in deletes nothing.
const DEFAULT_LISTS = {
  approachTypes: GENERIC_APPROACH_TYPES,
  'taxi.letters': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  'pushback.facings': ['North', 'South', 'East', 'West'],
};
// Every top level field of a profile - classify() must know each one: a field added to airportProfile.js and not
// handled there would change without anybody being asked (the self-test compares both).
const PROFILE_FIELDS = [
  'schema', 'icao', 'name', 'city', 'country', 'timezone', 'reference', 'elevationFt', 'magneticDeclinationDeg',
  'transitionAltitudeFt', 'metarIcao', 'stationPrefixes', 'runways', 'goAround', 'vfr', 'approachTypes', 'taxi',
  'pushback', 'gates', 'frequencies', 'stands', 'seats', 'procedures', 'meta',
];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
  fs.renameSync(`${file}.tmp`, file);
}

// Great-circle distance in NM (the formula of stands.js)
function distanceNm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// { free, invasive } - what a change from `before` to `after` (both sanitized) does, as lines for the owner's mail.
// Lists count as sets: a value gone and another one there is a rename (free), more gone than there is a deletion.
function classify(before, after) {
  const free = [];
  const invasive = [];
  let entries = 0; // entries of the lists the 30 % rule looks at (not the AIRAC ones) ...
  let replaced = 0; // ... and how many of them are gone or renamed

  const few = (list) => `${list.slice(0, 6).join(', ')}${list.length > 6 ? ', ...' : ''}`;
  const scalar = (what, a, b) => {
    if (!same(a, b)) free.push(`${what}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  };
  const items = (what, a = [], b = [], { volatile = false } = {}) => {
    const old = DEFAULT_LISTS[what] && sameSet(a, DEFAULT_LISTS[what]) ? [] : a;
    const gone = old.filter((x) => !b.includes(x));
    const added = b.filter((x) => !old.includes(x));
    if (!volatile) {
      entries += old.length;
      replaced += gone.length;
    }
    if (sameSet(a, b)) return; // the very same list - also a default one nobody touched - is no change
    if (gone.length > added.length) invasive.push(`${what}: ${gone.length - added.length} deleted (${few(gone)})`);
    else if (gone.length || added.length) free.push(`${what}: ${gone.length ? `${few(gone)} -> ` : '+ '}${few(added)}`);
  };
  const record = (what, a = {}, b = {}, options) => {
    items(what, Object.keys(a), Object.keys(b), options);
    for (const key of Object.keys(a)) if (Object.hasOwn(b, key)) scalar(`${what}.${key}`, a[key], b[key]);
  };

  for (const key of ['name', 'city', 'country', 'timezone', 'elevationFt', 'magneticDeclinationDeg', 'transitionAltitudeFt', 'metarIcao']) {
    scalar(key, before[key], after[key]);
  }
  const moved = distanceNm(before.reference, after.reference);
  if (moved > MOVED_NM) invasive.push(`reference: moved by ${moved.toFixed(1)} NM`);
  else scalar('reference', before.reference, after.reference);
  items('stationPrefixes', before.stationPrefixes, after.stationPrefixes);

  const R = before.runways;
  const N = after.runways;
  scalar('runways.defaultConfig', R.defaultConfig, N.defaultConfig);
  const was = new Map(R.configs.map((c) => [c.id, c]));
  const now = new Map(N.configs.map((c) => [c.id, c]));
  const rebuilt = was.size !== now.size || [...was].some(([id, c]) => !now.has(id) || !sameSet(c.runways, now.get(id).runways) || c.centerRunway !== now.get(id).centerRunway);
  if (rebuilt) invasive.push('runways.configs: configurations or their runways changed');
  const byCode = (stars) => Object.fromEntries(stars.map((s) => [s.code, s.routing]));
  for (const [id, c] of was) {
    const n = now.get(id);
    if (!n) continue;
    items(`runways.configs.${id}.crossingPoints`, c.crossingPoints, n.crossingPoints);
    record(`runways.configs.${id}.stars`, byCode(c.stars), byCode(n.stars), { volatile: true });
  }
  items('runways.independent', R.independent, N.independent);
  const degs = (headings) => Object.fromEntries(headings.map((h) => [h.runway, h.deg]));
  record('runways.headings', degs(R.headings), degs(N.headings));
  scalar('runways.tailwindWatch', R.tailwindWatch, N.tailwindWatch);
  items('runways.restricted.runways', R.restricted?.runways, N.restricted?.runways);
  items('runways.restricted.typePrefixes', R.restricted?.typePrefixes, N.restricted?.typePrefixes);
  scalar('runways.restricted.vfr', R.restricted?.vfr, N.restricted?.vfr);

  scalar('goAround.altitude', before.goAround.altitude, after.goAround.altitude);
  scalar('goAround.secondary', before.goAround.secondary, after.goAround.secondary);
  scalar('goAround.arrival', before.goAround.arrival, after.goAround.arrival);
  record('goAround.waypoints', before.goAround.waypoints, after.goAround.waypoints);
  record('goAround.sectors', before.goAround.sectors, after.goAround.sectors);
  items('goAround.fallback', before.goAround.fallback, after.goAround.fallback);
  items('vfr.reportingPoints', before.vfr.reportingPoints, after.vfr.reportingPoints);
  scalar('vfr.clearedAltitude', before.vfr.clearedAltitude, after.vfr.clearedAltitude);
  items('approachTypes', before.approachTypes, after.approachTypes);
  items('taxi.letters', before.taxi.letters, after.taxi.letters);
  items('taxi.outStands', before.taxi.outStands, after.taxi.outStands);
  items('pushback.baa', before.pushback.baa, after.pushback.baa);
  items('pushback.facings', before.pushback.facings, after.pushback.facings);
  // stands by their names (one moved a little or added is free, one gone is a deletion); SIDs by their waypoints - they
  // change with every AIRAC cycle, so they stay out of the 30 % rule like the STAR transitions
  const standNames = (p) => (p.stands ?? []).map((s) => s.id);
  items('stands', standNames(before), standNames(after));
  // the gate preferences of the airlines, like the SIDs, change with the airport's own data and stay out of the 30 % rule
  record('gates.airlines', before.gates?.airlines, after.gates?.airlines, { volatile: true });
  items('gates.superHeavy', before.gates?.superHeavy, after.gates?.superHeavy, { volatile: true });
  items('gates.apronSouth', before.gates?.apronSouth, after.gates?.apronSouth);
  record('frequencies', before.frequencies, after.frequencies, { volatile: true });
  scalar('procedures.sidRules', before.procedures.sidRules, after.procedures.sidRules);
  items('procedures.starTransitions', before.procedures.starTransitions, after.procedures.starTransitions, { volatile: true });
  const sidWaypoints = (p) => Object.keys(p.procedures.sidTable ?? {});
  items('procedures.sidTable', sidWaypoints(before), sidWaypoints(after), { volatile: true });
  if (sameSet(sidWaypoints(before), sidWaypoints(after)) && !same(before.procedures.sidTable ?? {}, after.procedures.sidTable ?? {})) {
    free.push('procedures.sidTable: SIDs of existing waypoints changed');
  }
  if (!same(before.seats, after.seats)) invasive.push('seats: changed');

  if (entries >= 10 && replaced / entries > LARGE_SHARE) invasive.push(`${replaced} of ${entries} entries replaced at once`);
  return { free, invasive };
}

// '' when the profile fits the airport list (the relay has no way to look at the real airport), else what does not.
// lookup(icao): { lat, lon } | null (not in the list) | undefined (no list on this server: nothing to compare with)
function plausible(profile, lookup) {
  const known = lookup ? lookup(profile.icao) : undefined;
  if (known === undefined) return '';
  if (known === null) return `${profile.icao} is not in the airport list`;
  const off = distanceNm(profile.reference, known);
  if (off > NEAR_NM) return `reference: ${off.toFixed(0)} NM from where the airport list has ${profile.icao}`;
  for (const config of profile.runways.configs) {
    const bad = config.runways.find((r) => !/^(0[1-9]|[12]\d|3[0-6])/.test(r));
    if (bad) return `runways.configs: ${bad} is no runway number`;
  }
  for (const h of profile.runways.headings) {
    const apart = Math.abs(((h.deg - Number(h.runway.slice(0, 2)) * 10 + 540) % 360) - 180);
    if (apart > HEADING_TOLERANCE) return `runways.headings: ${h.runway} at ${h.deg} degrees does not fit its number`;
  }
  return '';
}

// at most `max` per `windowMs` for one key (an internet address)
function createRateLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  return (key) => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    const allowed = recent.length < max;
    if (allowed) recent.push(t);
    hits.set(key, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (v.every((x) => t - x >= windowMs)) hits.delete(k);
    return allowed;
  };
}

const code = (v) => (/^[A-Za-z]{4}$/.test(String(v)) ? String(v).toUpperCase() : '');
const cleanName = (v) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} .'_-]/gu, '').trim().slice(0, 40) : '');
const fail = (error, status = 400) => ({ ok: false, error, status });

// dir: where the records live (DATA_DIR/library); shippedDir: airports/*.json; lookup: see plausible()
function createLibrary({ dir, shippedDir = '', lookup, now = () => new Date().toISOString(), newToken = () => crypto.randomBytes(16).toString('hex') }) {
  const recordFile = (icao) => path.join(dir, `${icao}.json`);
  const pendingFile = (token) => path.join(dir, 'pending', `${token}.json`);
  let listed = null; // { at, value } - GET /library is open to everybody

  function shipped(icao) {
    const raw = shippedDir && read(path.join(shippedDir, `${icao}.json`));
    const result = raw && sanitize(raw);
    return result?.ok ? { icao, revision: 0, status: 'verified', contributor: '', updatedBy: '', createdAt: '', updatedAt: '', profile: result.profile } : null;
  }
  const get = (icao) => (code(icao) ? read(recordFile(code(icao))) ?? shipped(code(icao)) : null);
  const names = (where) => {
    try {
      return fs.readdirSync(where).filter((n) => /^[A-Z]{4}\.json$/.test(n)).map((n) => n.slice(0, 4));
    } catch {
      return [];
    }
  };

  function list() {
    if (listed && Date.now() - listed.at < LIST_CACHE_MS) return listed.value;
    const value = [...new Set([...names(dir), ...names(shippedDir)])]
      .sort()
      .map((icao) => get(icao))
      .filter(Boolean)
      // unverified: how many values nobody confirmed yet; incomplete: wizard steps that were skipped (profile meta)
      .map(({ profile, ...record }) => ({ ...record, name: profile.name, city: profile.city, country: profile.country, unverified: profile.meta.unverified.length, incomplete: Boolean(profile.meta.skipped) }));
    listed = { at: Date.now(), value };
    return value;
  }

  function archive(record) {
    write(path.join(dir, 'history', `${record.icao}.${record.revision}.json`), record);
    const old = fs.readdirSync(path.join(dir, 'history')).filter((n) => n.startsWith(`${record.icao}.`));
    old.sort((a, b) => parseInt(b.split('.')[1], 10) - parseInt(a.split('.')[1], 10));
    for (const n of old.slice(KEEP_REVISIONS)) fs.rmSync(path.join(dir, 'history', n), { force: true });
  }

  function oldestKept(icao) {
    try {
      const mine = fs.readdirSync(path.join(dir, 'history')).filter((n) => n.startsWith(`${icao}.`));
      mine.sort((a, b) => parseInt(a.split('.')[1], 10) - parseInt(b.split('.')[1], 10));
      return mine.length ? read(path.join(dir, 'history', mine[0])) : null;
    } catch {
      return null;
    }
  }

  function put(icao, profile, by, current) {
    const stamp = now();
    if (current && fs.existsSync(recordFile(icao))) archive(current);
    const record = {
      icao,
      revision: (current?.revision ?? 0) + 1,
      status: current?.status ?? 'community',
      contributor: current?.contributor || by,
      updatedBy: by,
      createdAt: current?.createdAt || stamp,
      updatedAt: stamp,
      profile,
    };
    write(recordFile(icao), record);
    listed = null;
    return record.revision;
  }

  function pending() {
    const cutoff = Date.parse(now()) - PENDING_DAYS * 86400000;
    let files = [];
    try {
      files = fs.readdirSync(path.join(dir, 'pending')).filter((n) => /^[0-9a-f]{32}\.json$/.test(n));
    } catch {
      return [];
    }
    return files.flatMap((n) => {
      const entry = read(path.join(dir, 'pending', n));
      if (entry && Date.parse(entry.createdAt) >= cutoff) return [entry];
      fs.rmSync(path.join(dir, 'pending', n), { force: true });
      return [];
    });
  }
  // the waiting change with the record it would replace, for the owner's review page
  const proposal = (token) => {
    const entry = /^[0-9a-f]{32}$/.test(String(token)) ? read(pendingFile(token)) : null;
    return entry && { ...entry, current: get(entry.icao) };
  };

  // { ok, result: 'created' | 'updated' | 'unchanged' | 'pending', ... } or { ok: false, error, status }
  function submit(rawIcao, raw, { contributor = '' } = {}) {
    const icao = code(rawIcao);
    if (!icao) return fail('icao: four letters expected');
    const checked = sanitize(raw);
    if (!checked.ok) return fail(checked.error);
    const profile = checked.profile;
    if (profile.icao !== icao) return fail(`icao: the profile is for ${profile.icao}, not ${icao}`);
    const why = plausible(profile, lookup);
    if (why) return fail(why);
    const by = cleanName(contributor);

    const current = get(icao);
    if (!current) {
      if (names(dir).length >= MAX_AIRPORTS) return fail('The library is full', 507);
      return { ok: true, result: 'created', revision: put(icao, profile, by, null) };
    }
    if (same(current.profile, profile)) return { ok: true, result: 'unchanged', revision: current.revision };
    const diff = classify(current.profile, profile);
    // small steps must not add up: the 30 % rule also runs against the oldest revision still kept
    const first = oldestKept(icao);
    const total = first && first.revision < current.revision ? classify(first.profile, profile).invasive.filter((r) => /replaced at once/.test(r)) : [];
    const reasons = [
      ...(current.status === 'verified' ? ['verified profile: every change is checked'] : []),
      ...diff.invasive,
      ...total.filter((r) => !diff.invasive.includes(r)).map((r) => `since revision ${first.revision}: ${r}`),
    ];
    if (!reasons.length) return { ok: true, result: 'updated', revision: put(icao, profile, by, current), changes: diff.free };

    const hash = crypto.createHash('sha1').update(JSON.stringify(profile)).digest('hex');
    const waiting = pending();
    const twin = waiting.find((p) => p.icao === icao && p.hash === hash);
    if (twin) return { ok: true, result: 'pending', token: twin.token, reasons, duplicate: true };
    if (waiting.filter((p) => p.icao === icao).length >= MAX_PENDING_PER_AIRPORT || waiting.length >= MAX_PENDING) {
      return fail('Changes for this airport are already waiting for the owner - try again later', 429);
    }
    const entry = { token: newToken(), icao, base: current.revision, hash, contributor: by, createdAt: now(), notified: false, reasons, changes: diff.free, profile };
    write(pendingFile(entry.token), entry);
    return { ok: true, result: 'pending', token: entry.token, reasons };
  }

  function decide(token, approve) {
    const entry = proposal(token);
    if (!entry) return fail('This change was decided already or has expired', 404);
    fs.rmSync(pendingFile(token), { force: true });
    if (!approve) return { ok: true, result: 'rejected', icao: entry.icao };
    return { ok: true, result: 'approved', icao: entry.icao, revision: put(entry.icao, entry.profile, entry.contributor, entry.current) };
  }

  function markNotified(token) {
    const entry = read(pendingFile(token));
    if (entry) write(pendingFile(token), { ...entry, notified: true });
  }

  return { get, list, submit, proposal, decide, markNotified, unnotified: () => pending().filter((p) => !p.notified) };
}

module.exports = { createLibrary, createRateLimiter, classify, plausible };

// `node src/relay/library.js` - the rule of who may change what, played through on a temporary library.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const shippedDir = path.join(__dirname, '..', '..', '..', 'airports');
  const eddf = sanitize(read(path.join(shippedDir, 'EDDF.json'))).profile;
  const everything = sanitize({ ...eddf, stands: [{ id: 'A1', ...eddf.reference }], gates: { airlines: { DLH: { name: 'Lufthansa', gates: ['A1'] } } }, frequencies: { EDDF_TWR: '119.905' } }).profile; // a profile with the optional fields too
  assert.deepEqual(Object.keys(everything).sort(), [...PROFILE_FIELDS].sort(), 'classify() must know every field of a profile');

  const stands = Array.from({ length: 20 }, (_, i) => `A${i + 1}`);
  const munich = (change) => {
    const p = {
      schema: 1, icao: 'EDDM', name: 'Munich', reference: { lat: 48.3538, lon: 11.7861 }, elevationFt: 1487,
      runways: {
        configs: [{ id: '26', runways: ['26L', '26R'] }, { id: '08', runways: ['08L', '08R'] }],
        headings: [{ runway: '26', deg: 262 }, { runway: '08', deg: 82 }],
      },
      taxi: { outStands: stands }, procedures: { starTransitions: ['AAA', 'BBB', 'CCC'] },
    };
    change?.(p);
    return p;
  };
  const known = { EDDM: { lat: 48.3538, lon: 11.7861 }, EDDF: eddf.reference, EDDH: { lat: 53.63, lon: 9.99 } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-library-'));
  try {
    let clock = Date.parse('2026-12-01T10:00:00Z');
    let tokens = 0;
    const library = createLibrary({
      dir, shippedDir, lookup: (icao) => known[icao] ?? null,
      now: () => new Date(clock).toISOString(), newToken: () => (++tokens).toString(16).padStart(32, 'a'),
    });
    const submit = (change, who = 'Tester') => library.submit('EDDM', munich(change), { contributor: who });

    // a new airport is live at once, as "community"
    assert.equal(library.get('EDDF').status, 'verified', 'the shipped profiles are verified');
    let r = library.submit('eddm', munich(), { contributor: 'Max <b>Muster</b> 1234' });
    assert.deepEqual([r.ok, r.result, r.revision], [true, 'created', 1]);
    assert.deepEqual([library.get('EDDM').status, library.get('EDDM').contributor], ['community', 'Max bMusterb 1234']);
    assert.equal(submit().result, 'unchanged');
    // a default list nobody touched is no change, whatever else waits for the owner
    const first = submit((p) => (p.taxi.outStands = p.taxi.outStands.slice(1)));
    assert.equal(first.result, 'pending');
    assert.deepEqual(library.proposal(first.token).changes, [], 'untouched default lists are not listed as changes');
    assert.equal(library.decide(first.token, false).result, 'rejected');

    // single values are free: a revision each, the old one kept
    r = submit((p) => { p.taxi.outStands = [...stands, 'A21']; p.transitionAltitudeFt = 6000; p.vfr = { reportingPoints: ['NORD'] }; });
    assert.deepEqual([r.result, r.revision], ['updated', 2]);
    assert.ok(r.changes.some((c) => c.startsWith('transitionAltitudeFt')));
    assert.ok(fs.existsSync(path.join(dir, 'history', 'EDDM.1.json')));
    const renamed = (p) => { p.taxi.outStands = [...stands.slice(1), 'A21', 'B1']; p.transitionAltitudeFt = 6000; p.vfr = { reportingPoints: ['NORD'] }; };
    r = submit(renamed); // A1 -> B1
    assert.deepEqual([r.result, r.revision], ['updated', 3], 'a stand renamed is no deletion');
    const airac = (p) => { renamed(p); p.procedures = { starTransitions: ['AAB', 'BBC', 'CCD', 'DDE'] }; };
    assert.equal(submit(airac).result, 'updated', 'procedure designators counted up change freely');
    const refined = (p) => { airac(p); p.taxi.letters = ['A', 'B', 'C']; p.approachTypes = ['ILS']; };
    r = submit(refined);
    assert.deepEqual([r.result, r.revision], ['updated', 5], 'a default list narrowed down to the real values is no deletion');

    // what deletes or rebuilds waits for the owner: everybody else keeps revision 5
    const waits = (change, part) => {
      const x = submit((p) => { refined(p); change(p); });
      assert.equal(x.result, 'pending', `${part}: ${x.error ?? x.result}`);
      assert.ok(x.reasons.some((s) => s.includes(part)), x.reasons.join());
      assert.equal(library.get('EDDM').revision, 5);
      return x;
    };
    const rejected = (x) => assert.equal(library.decide(x.token, false).result, 'rejected');
    const deleteStand = (p) => (p.taxi.outStands = p.taxi.outStands.slice(1));
    const one = waits(deleteStand, 'taxi.outStands: 1 deleted (A2)');
    const again = waits(deleteStand, 'deleted');
    assert.deepEqual([again.token, again.duplicate], [one.token, true], 'the same change twice is one proposal');
    rejected(one);
    const seat = (key, label, positions) => ({ key, label, positions });
    rejected(waits((p) => (p.seats = { groups: [seat('delivery', 'Delivery', ['Delivery']), seat('apron', 'Apron', ['Apron']), seat('tower', 'Tower', ['Tower']), seat('approach', 'Approach', ['Approach'])] }), 'seats: changed'));
    rejected(waits((p) => (p.runways.configs[0].runways = ['26L']), 'runways.configs'));
    rejected(waits((p) => (p.reference.lat += 0.05), 'reference: moved by 3.0 NM'));
    const mass = waits((p) => (p.taxi.outStands = p.taxi.outStands.map((s, i) => (i < 10 ? `C${i}` : s))), 'entries replaced at once');
    const two = waits((p) => (p.taxi.outStands = p.taxi.outStands.slice(2)), 'deleted');
    const three = waits((p) => (p.taxi.outStands = p.taxi.outStands.slice(3)), 'deleted');
    const over = submit((p) => { refined(p); p.taxi.outStands = p.taxi.outStands.slice(4); });
    assert.deepEqual([over.ok, over.status], [false, 429], 'at most three waiting changes per airport');

    // the owner decides
    assert.equal(library.unnotified().length, 3);
    library.markNotified(mass.token);
    assert.equal(library.unnotified().length, 2);
    assert.equal(library.proposal(two.token).current.revision, 5);
    assert.deepEqual([library.proposal('../../etc/passwd'), library.proposal('x')], [null, null], 'a token is no path');
    assert.deepEqual(library.decide(two.token, true), { ok: true, result: 'approved', icao: 'EDDM', revision: 6 });
    assert.equal(library.decide(two.token, true).status, 404, 'decided once');
    rejected(mass);
    rejected(three);
    assert.equal(library.get('EDDM').revision, 6);
    assert.equal(library.unnotified().length, 0);

    // a verified profile: every change is the owner's
    const frankfurt = structuredClone(eddf);
    frankfurt.taxi.outStands = [...frankfurt.taxi.outStands, 'V999'];
    r = library.submit('EDDF', frankfurt, { contributor: '4711' });
    assert.deepEqual([r.result, r.reasons[0]], ['pending', 'verified profile: every change is checked']);
    assert.deepEqual(library.get('EDDF').profile.taxi.outStands, eddf.taxi.outStands);
    assert.equal(library.decide(r.token, true).revision, 1);
    assert.deepEqual([library.get('EDDF').status, library.get('EDDF').profile.taxi.outStands.length], ['verified', eddf.taxi.outStands.length + 1]);

    // plausibility: where and how the airport is
    const refused = (icao, change, part) => {
      const x = library.submit(icao, munich(change));
      assert.equal(x.ok, false, `${part} should be refused`);
      assert.ok(x.error.includes(part), x.error);
    };
    refused('EDDM', (p) => (p.icao = 'EDDF'), 'not EDDM');
    refused('EDD', undefined, 'icao');
    refused('EDDM', (p) => (p.reference.lat = 49.5), 'reference');
    refused('ZZZZ', (p) => (p.icao = 'ZZZZ'), 'not in the airport list');
    refused('EDDM', (p) => (p.runways.headings[0].deg = 300), 'does not fit its number');
    refused('EDDM', (p) => (p.runways.configs[0].runways = ['26L', '99R']), 'no runway number');
    refused('EDDM', (p) => (p.timezone = 'Mars/Olympus'), 'timezone');
    assert.equal(library.submit('EDDM', 'nonsense').ok, false);
    assert.equal(library.get('../EDDM'), null);

    // the list: no profiles inside, no tokens
    const all = library.list();
    assert.deepEqual(all.map((a) => a.icao), ['EDDF', 'EDDM']);
    assert.deepEqual([all[1].name, all[1].status, all[1].revision, 'profile' in all[1]], ['Munich', 'community', 6, false]);
    assert.deepEqual([all[0].unverified, all[0].incomplete], [0, false], 'a shipped profile is checked and complete');
    assert.deepEqual([all[1].unverified, all[1].incomplete], [0, false]);
    // a wizard step skipped / a value nobody confirmed: single values, free - and the list says so
    r = library.submit('EDDM', { ...library.get('EDDM').profile, meta: { source: 'autofill', unverified: ['seats'], skipped: ['go-around'] } });
    assert.equal(r.result, 'updated');
    const flagged = library.list().find((a) => a.icao === 'EDDM');
    assert.deepEqual([flagged.unverified, flagged.incomplete], [1, true]);

    // a waiting change expires after a month
    submit((p) => { refined(p); p.taxi.outStands = []; });
    assert.equal(library.unnotified().length, 1);
    clock += 31 * 86400000;
    assert.equal(library.unnotified().length, 0, 'forgotten proposals do not pile up');

    // the history keeps the last 20 revisions
    for (let i = 0; i < 25; i += 1) assert.equal(library.submit('EDDM', { ...library.get('EDDM').profile, elevationFt: 1500 + i }).result, 'updated');
    assert.equal(fs.readdirSync(path.join(dir, 'history')).filter((n) => n.startsWith('EDDM.')).length, 20);

    // stands and SIDs: added or moved freely, deleted only with the owner; a new AIRAC changes SIDs freely
    const hamburg = {
      schema: 1, icao: 'EDDH', name: 'Hamburg', reference: { lat: 53.63, lon: 9.99 }, elevationFt: 53,
      runways: { configs: [{ id: '23', runways: ['23'] }, { id: '05', runways: ['05'] }] },
      stands: Array.from({ length: 12 }, (_, i) => ({ id: `P${i + 1}`, lat: 53.63 + i * 1e-4, lon: 9.99 })),
      procedures: { sidTable: { NIE: [{ designator: 'A', counter: '1', runways: ['23'], climb: 50 }], SUK: [{ designator: 'B', counter: '2', runways: ['05'], climb: null }] } },
    };
    assert.equal(library.submit('EDDH', hamburg).result, 'created');
    const edit = (change) => {
      const p = structuredClone(library.get('EDDH').profile);
      change(p);
      return library.submit('EDDH', p);
    };
    r = edit((p) => { p.stands.push({ id: 'P13', lat: 53.6312, lon: 9.99 }); p.stands[0].lat += 0.0001; });
    assert.deepEqual([r.result, r.revision], ['updated', 2], 'a stand added or moved is free');
    assert.equal(edit((p) => (p.stands = p.stands.map((s) => (s.id === 'P2' ? { ...s, id: 'Q2' } : s)))).result, 'updated', 'a stand renamed is no deletion');
    r = edit((p) => (p.stands = p.stands.slice(1)));
    assert.equal(r.result, 'pending');
    assert.ok(r.reasons.some((s) => s.startsWith('stands: 1 deleted (P1)')), r.reasons.join());
    assert.equal(library.decide(r.token, false).result, 'rejected');
    r = edit((p) => { p.procedures.sidTable.NIE = [{ designator: 'B', counter: '2', runways: ['23'], climb: 50 }]; });
    assert.equal(r.result, 'updated', 'a new AIRAC counts SIDs up');
    assert.ok(r.changes.some((s) => s.startsWith('procedures.sidTable')), r.changes.join());
    assert.equal(edit((p) => (p.procedures.sidTable.XYZ = [{ designator: 'C', counter: '1', runways: ['23'], climb: null }])).result, 'updated', 'a SID waypoint added');
    r = edit((p) => { delete p.procedures.sidTable.XYZ; delete p.procedures.sidTable.SUK; });
    assert.equal(r.result, 'pending', 'SID waypoints deleted wait for the owner');
    assert.ok(r.reasons.some((s) => s.startsWith('procedures.sidTable: 2 deleted')), r.reasons.join());
    assert.equal(library.decide(r.token, false).result, 'rejected');

    // small steps do not add up: each rename alone is free, together they pass 30 % of the oldest kept revision
    const rename = (...ids) => edit((p) => (p.stands = p.stands.map((s) => (ids.includes(s.id) ? { ...s, id: `R${s.id}` } : s))));
    assert.equal(rename('P3', 'P4').result, 'updated', '3 of 12 stands renamed since the first revision');
    r = rename('P5', 'P6');
    assert.equal(r.result, 'pending', '5 of 12 together');
    assert.ok(r.reasons.some((s) => /^since revision \d+: \d+ of \d+ entries replaced at once/.test(s)), r.reasons.join());
    assert.equal(library.decide(r.token, false).result, 'rejected');

    const limited = createRateLimiter({ max: 2, windowMs: 1000, now: () => clock });
    assert.deepEqual([limited('a'), limited('a'), limited('a'), limited('b')], [true, true, false, true]);
    clock += 1001;
    assert.equal(limited('a'), true, 'the window passes');
    console.log('relay/library: ok');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
