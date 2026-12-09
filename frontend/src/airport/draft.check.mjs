// `node frontend/src/airport/draft.check.mjs` - the wizard's draft logic, played through against the real autofill and
// the real sanitizer of the backend. Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  STEPS, startDraft, isDone, confirm, skip, mark, setIn, getIn, problems, finish, stepOfError, runwayNumbers,
  addPosition, renamePosition, removePosition, makeRule, setColumns, positionsOf, describePublish,
} from './draft.js';

const require = createRequire(import.meta.url);
const { sanitize, genericSeats } = require('../../../backend/src/airportProfile.js');
const { createAutofill } = require('../../../backend/src/airportAutofill.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-draft-'));
try {
  const file = path.join(dir, 'ICAO_Runways.json');
  fs.writeFileSync(file, JSON.stringify({ airports: { EDDM: { n: 'Munich Airport', c: 'Munich', k: 'DE', la: 48.3538, lo: 11.7861, e: 1487, r: [['08L', 83.4, '26R', 263.4, 13123], ['08R', 83.4, '26L', 263.4, 13123]] } } }));
  const autofill = createAutofill(file);
  const munich = autofill.build('EDDM').profile;
  const ok = (profile) => {
    const result = sanitize(profile);
    assert.equal(result.ok, true, result.error);
    return result.profile;
  };

  // --- a fresh autofill: everything that needs a human is open, the optional pages are skipped ---
  const start = startDraft(munich, { fresh: true });
  const keys = STEPS.flatMap((s) => s.keys);
  assert.deepEqual(keys.filter((k) => !start.draft.meta.unverified.includes(k)), [], 'every key of the pages is listed as open');
  assert.deepEqual(start.draft.meta.skipped, ['details', 'go-around', 'vfr', 'taxi', 'sid-star', 'stands', 'gates']);
  assert.ok(STEPS.every((s) => !isDone(start.draft, s.id)), 'nothing is done yet');
  assert.deepEqual(start.baseline, munich, 'the baseline is what the autofill delivered');
  assert.equal(start.draft.runways.configs[0].id, '26');
  assert.equal(munich.meta.skipped, undefined, 'the autofill itself does not know the wizard');

  // --- marks: fetched, to be checked, changed by hand ---
  assert.equal(mark(start, 'name'), 'auto');
  assert.equal(mark(start, 'timezone'), 'check');
  assert.equal(mark(start, 'runways.configs'), 'check');
  const typed = { draft: setIn(start.draft, 'name', 'Franz Josef Strauss'), baseline: start.baseline };
  assert.equal(mark(typed, 'name'), 'edited');
  assert.equal(mark(typed, 'timezone'), 'check', 'an edit elsewhere changes nothing here');
  assert.equal(mark({ draft: start.draft, baseline: null }, 'name'), '', 'no autofill, nothing was fetched');
  assert.equal(getIn(typed.draft, 'reference.lat'), 48.3538);
  assert.equal(setIn({ a: { b: 1 } }, 'a.c.d', 2).a.c.d, 2);
  assert.equal(start.draft.name, 'Munich Airport', 'a start is a copy: nothing leaks back into the profile');

  // --- confirm / skip ---
  let d = confirm(start.draft, 'airport');
  assert.deepEqual(['timezone', 'transitionAltitudeFt', 'magneticDeclinationDeg'].filter((k) => d.meta.unverified.includes(k)), []);
  assert.equal(isDone(d, 'airport'), true);
  assert.equal(isDone(d, 'runways'), false);
  assert.equal(mark({ draft: d, baseline: start.baseline }, 'timezone'), 'auto', 'confirmed and unchanged: fetched, accepted');
  assert.equal(start.draft.meta.unverified.includes('timezone'), true, 'confirming does not touch the old draft');
  assert.equal(skip(d, 'seats'), d, 'a required page cannot be skipped');
  d = skip(d, 'vfr');
  assert.deepEqual(d.meta.skipped, ['details', 'go-around', 'vfr', 'taxi', 'sid-star', 'stands', 'gates']);
  d = confirm(d, 'vfr');
  assert.deepEqual(d.meta.skipped, ['details', 'go-around', 'taxi', 'sid-star', 'stands', 'gates']);
  for (const step of STEPS) d = confirm(d, step.id);
  assert.equal('skipped' in d.meta, false, 'all done: no skipped list');
  assert.deepEqual(d.meta.unverified, []);

  // --- what goes to the server ---
  const incomplete = ok(finish(start.draft));
  assert.deepEqual(incomplete.meta.skipped, ['details', 'go-around', 'vfr', 'taxi', 'sid-star', 'stands', 'gates'], 'an incomplete profile says so');
  assert.deepEqual(incomplete.meta.unverified.sort(), [...start.draft.meta.unverified].sort());
  const complete = ok(finish(d));
  assert.equal('skipped' in complete.meta, false);
  assert.deepEqual(complete.meta.unverified, []);
  assert.equal(complete.meta.source, 'autofill');

  // --- blank start: not valid, says what is missing and where ---
  const blank = startDraft(autofill.build('ZZZZ', { blank: true }).profile, { fresh: true });
  assert.equal(blank.baseline, null);
  const missing = problems(blank.draft);
  assert.deepEqual(missing.map((p) => p.step), ['airport', 'runways']);
  assert.equal(sanitize(finish(blank.draft)).ok, false);
  let filled = setIn(blank.draft, 'reference', { lat: 50, lon: 8 });
  filled = setIn(filled, 'runways.configs', [{ id: '09', runways: ['09L', '09R'], centerRunway: null }]);
  assert.deepEqual(problems(filled), []);
  assert.equal(finish(filled).runways.defaultConfig, '09', 'the default configuration follows the first one when it is not set');
  ok(finish(filled));
  const broken = setIn(setIn(filled, 'runways.configs', [{ id: '', runways: [] }, { id: '', runways: ['09'], centerRunway: '27' }]), 'name', ' ');
  assert.deepEqual(new Set(problems(broken).map((p) => p.step)), new Set(['airport', 'runways']));
  assert.ok(problems(broken).length >= 4);
  assert.deepEqual(problems(setIn(filled, 'runways.configs', [{ id: '09', runways: ['09'] }, { id: '09', runways: ['27'] }])).map((p) => p.step), ['runways'], 'twice the same name');
  assert.equal(problems(setIn(filled, 'timezone', 'Mars/Olympus'))[0].step, 'airport');

  // --- go-around entries of a runway that is gone would be refused by the sanitizer: finish() drops them ---
  let go = setIn(complete, 'goAround.waypoints', { 26: 'EDDM' });
  go = setIn(go, 'goAround.waypoints', { '26L': 'MIQ', '08L': 'MIC' });
  go = setIn(go, 'goAround.sectors', { '08L': 'EDMM_N_APP' });
  assert.equal(sanitize(go).ok, true);
  go = setIn(go, 'runways.configs', go.runways.configs.map((c) => ({ ...c, runways: c.runways.filter((r) => r !== '08L') })));
  assert.equal(sanitize(go).ok, false, 'the sanitizer refuses a go-around entry of a runway nobody has');
  const pruned = finish({ ...go, meta: { ...go.meta, skipped: [] } });
  assert.deepEqual([pruned.goAround.waypoints, pruned.goAround.sectors], [{ '26L': 'MIQ' }, {}]);
  ok(pruned);
  assert.deepEqual(runwayNumbers(munich), ['08', '26']);

  // --- seats: add, rename, remove keep the profile valid ---
  const seats = genericSeats();
  const withSeats = (s) => ok({ ...complete, seats: s });
  let r = addPosition(seats, 'delivery', 'Clearance');
  assert.deepEqual(r.seats.groups[0].positions, ['Delivery', 'Clearance']);
  withSeats(r.seats);
  assert.match(addPosition(seats, 'tower', 'Apron').error, /only be used once/);
  for (const name of ['', ' ', 'x'.repeat(25), '-Tower', 'Tower;', 'A\nB']) assert.ok(addPosition(seats, 'tower', name).error, `"${name}" is no seat name`);
  assert.match(addPosition({ ...seats, groups: seats.groups.map((g) => ({ ...g, positions: Array.from({ length: 8 }, (_, i) => `S${g.key}${i}`) })) }, 'tower', 'Nine').error, /at most 8/);
  // every name the draft logic takes, the sanitizer takes too (and the other way round)
  for (const name of ['Ground', 'Apron 2', 'Tower/Ground', 'Süd', 'A.B', 'Ground-1']) withSeats(addPosition(seats, 'apron', name).seats);

  r = renamePosition(seats, 'Apron', 'Ground');
  assert.deepEqual(r.seats.groups[1].positions, ['Ground']);
  assert.ok(r.seats.callsignRules.some((rule) => rule.position === 'Ground' && rule.has.includes('_GND')), 'the callsign rule follows');
  assert.ok(!r.seats.callsignRules.some((rule) => rule.position === 'Apron'));
  assert.equal(renamePosition(seats, 'Approach', 'Radar').seats.approachColumns.Radar[0], 'inbound', 'so do the approach columns');
  assert.equal('Approach' in renamePosition(seats, 'Approach', 'Radar').seats.approachColumns, false);
  withSeats(r.seats);
  assert.match(renamePosition(seats, 'Apron', 'Tower').error, /only be used once/);
  assert.equal(renamePosition(seats, 'Apron', 'Apron').seats, seats, 'the same name: nothing to do');

  r = removePosition(seats, 'Arrival');
  assert.deepEqual(r.seats.groups[3].positions, ['Approach', 'Departure']);
  assert.ok(!r.seats.callsignRules.some((rule) => rule.position === 'Arrival'), 'the rule that sent callsigns there goes with it');
  assert.equal('Arrival' in r.seats.approachColumns, false);
  withSeats(r.seats);
  assert.match(removePosition(seats, 'Delivery').error, /at least one seat/, 'a group keeps one seat');
  const north = { ...seats, groups: seats.groups.map((g) => (g.key === 'apron' ? { ...g, positions: ['Apron', 'Apron North'] } : g)), callsignRules: [{ has: ['_GND'], position: 'Apron', north: 'Apron North' }, ...seats.callsignRules.slice(2)] };
  withSeats(north);
  const lost = removePosition(north, 'Apron North').seats;
  assert.deepEqual(lost.callsignRules[0], { has: ['_GND'], position: 'Apron' }, 'a rule that only named it as a variant keeps its seat');
  withSeats(lost);

  assert.deepEqual(makeRule({ kind: 'end', words: ' _del ', position: 'Delivery' }).rule, { end: '_DEL', position: 'Delivery' });
  assert.deepEqual(makeRule({ kind: 'has', words: '_gnd, _apr _gnd', position: 'Apron' }).rule, { has: ['_GND', '_APR'], position: 'Apron' });
  for (const bad of [{ kind: 'end', words: '' }, { kind: 'end', words: '_A _B' }, { kind: 'has', words: 'a' }, { kind: 'has', words: '_X1 _X2 _X3 _X4 _X5' }, { kind: 'has', words: '_g/nd' }, { kind: 'has', words: '_gnd!' }]) {
    assert.ok(makeRule({ ...bad, position: 'Apron' }).error, JSON.stringify(bad));
  }
  withSeats({ ...seats, callsignRules: [makeRule({ kind: 'has', words: '_GND', position: 'Apron' }).rule, makeRule({ kind: 'end', words: '_DEL', position: 'Delivery' }).rule] });
  assert.deepEqual(setColumns(seats, 'Approach', ['inbound', 'outbound']).approachColumns.Approach, ['inbound', 'outbound']);
  assert.equal('Approach' in setColumns(seats, 'Approach', []).approachColumns, false, 'no column: no entry');
  assert.deepEqual(positionsOf(seats), ['Delivery', 'Apron', 'Tower', 'Approach', 'Arrival', 'Departure']);

  // --- what the library answered, in words ---
  const said = (res) => describePublish(res);
  assert.match(said({ ok: true, result: 'created', revision: 1 }), /new airport \(revision 1\)/);
  assert.match(said({ ok: true, result: 'updated', revision: 4 }), /updated \(revision 4\)/);
  assert.match(said({ ok: true, result: 'unchanged', revision: 4 }), /exactly this airport/);
  assert.match(said({ ok: true, result: 'pending', token: 'x' }), /waits for the owner/);
  assert.equal(said({ ok: true, result: 'pending', token: 'x' }).includes('token'), false, 'the token never reaches the screen');
  assert.equal(said({ ok: false, error: 'The shared library is not reachable (timeout)' }), 'Not shared: The shared library is not reachable (timeout)');
  assert.equal(said(undefined), 'Not shared: ?');

  // --- errors of the server find their page ---
  assert.deepEqual(
    ['timezone: "x" is not a time zone', 'reference.lat: number', 'runways.configs[0].runways[1]: bad', 'runways.defaultConfig: x', 'stationPrefixes[0]: bad', 'seats.groups: x', 'runways.tailwindWatch.runway: x',
      'goAround.fallback[0]: x', 'vfr.reportingPoints[2]: x', 'taxi.letters[1]: x', 'pushback.baa[0]: x', 'profile: too large',
      'procedures.sidTable.ANEKI[0].runways: x', 'procedures.starTransitions[2]: x', 'stands[3].id: x', 'stands: a stand name may only be used once', 'gates.airlines.DLH.gates[0]: x'].map(stepOfError),
    ['airport', 'airport', 'runways', 'runways', 'stations', 'seats', 'details', 'go-around', 'vfr', 'taxi', 'taxi', null, 'sid-star', 'sid-star', 'stands', 'stands', 'gates']
  );

  // --- the real list: Frankfurt and Munich through the whole wizard logic ---
  const real = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..', 'ICAO_Runways.json');
  if (fs.existsSync(real)) {
    const all = createAutofill(real);
    for (const code of ['EDDM', 'EDDF', 'EDHL', 'KJFK', 'RJTT']) {
      const s = startDraft(all.build(code).profile, { fresh: true });
      assert.deepEqual(problems(s.draft).map((p) => p.step), [], `${code}: the autofill is a valid start`);
      let x = s.draft;
      for (const step of STEPS) x = confirm(x, step.id);
      ok(finish(x));
      ok(finish(s.draft));
    }
  }
  console.log('draft.check.mjs: ok');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
