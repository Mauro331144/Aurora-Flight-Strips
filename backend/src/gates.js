// Gate draw and airline names from the airport profile (airportProfile.js `gates`, `stands`): which gate an inbound gets, which
// apron it is on. The same for every airport - what differs is only the profile's data (Frankfurt's is in airports/EDDF.json).
//
// An airline's preferences are tokens: a stand "J6", a block "A15-25" or a pier "H", marked /S (flights from Schengen airports),
// /N (from non-Schengen airports) or /R (remote stand). The draw: the Schengen/non-Schengen marks narrow the choice when the
// airline has both and the origin is known; a specific stand beats a bare pier; a terminal gate beats a remote stand; an
// aircraft of the Super-Heavy class gets a Super-Heavy stand on one of the airline's piers when there is one. The result is
// then snapped to the nearest stand that really exists (`stands`), so a block like "A1-A40" cannot name a stand that is not there.
const fs = require('node:fs');

// FAA_ICAO_Telephony.json (scripts/fetch-telephony.js) -> { designator: telephony }
function readTelephonyFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).designators || {};
}

// "A15-25/S" -> { kind: 'range', prefix: 'A', start: 15, end: 25, tag: 'S' }; "J6" -> single; "H" -> pier
function parseGate(token) {
  const [body, tag = ''] = String(token).split('/');
  const range = /^([A-Z]{0,3})(\d{1,4})-(\d{1,4})$/.exec(body);
  if (range) return { kind: 'range', prefix: range[1], start: Number(range[2]), end: Number(range[3]), tag };
  if (/^[A-Z]{1,3}$/.test(body)) return { kind: 'pier', prefix: body, label: body, tag };
  return { kind: 'single', prefix: /^[A-Z]*/.exec(body)[0], label: body, tag };
}

// ["A54-66", "B26"] -> ["A54", ..., "A66", "B26"]
function expandStands(tokens = []) {
  return tokens.flatMap((token) => {
    const g = parseGate(token);
    if (g.kind !== 'range') return [g.label];
    return Array.from({ length: g.end - g.start + 1 }, (_, i) => `${g.prefix}${g.start + i}`);
  });
}

// isSchengenFlight: true / false / null (origin unknown: no narrowing). null = no gate data for this airline.
function drawGate(gates, airlineCode, isSchengenFlight, isSuperHeavy, random = Math.random) {
  const entry = gates?.airlines?.[(airlineCode || '').toUpperCase()];
  if (!entry) return null;
  let pool = entry.gates.map(parseGate);
  if (isSchengenFlight !== null && pool.some((c) => c.tag === 'S') && pool.some((c) => c.tag === 'N')) {
    pool = pool.filter((c) => c.tag === (isSchengenFlight ? 'S' : 'N'));
  }
  if (pool.length === 0) return null;
  const specific = pool.filter((c) => c.kind !== 'pier');
  if (specific.length > 0) pool = specific;
  const terminal = pool.filter((c) => c.tag !== 'R');
  if (terminal.length > 0) pool = terminal;

  if (isSuperHeavy) {
    const piers = new Set(pool.map((c) => c.prefix.charAt(0)));
    const own = expandStands(gates.superHeavy).filter((id) => piers.has(id.charAt(0)));
    if (own.length > 0) return own[Math.floor(random() * own.length)];
  }
  const pick = pool[Math.floor(random() * pool.length)];
  if (pick.kind === 'range') return `${pick.prefix}${Math.floor(random() * (pick.end - pick.start + 1)) + pick.start}`;
  return pick.label;
}

// A drawn gate that is no real stand ("A33" where only A32 and A34 exist, or a bare pier "H") becomes the nearest real stand
// of the same letters; unchanged when there are no stands or nothing of that pier.
function snapToStand(drawn, stands, random = Math.random) {
  if (!drawn || !stands?.length) return drawn;
  if (stands.some((s) => s.id === drawn)) return drawn;
  const bare = drawn.match(/^([A-Z]{1,2})$/);
  if (bare) {
    const pier = stands.filter((s) => s.id.match(/^([A-Z]{1,2})\d/)?.[1] === bare[1]);
    return pier.length ? pier[Math.floor(random() * pier.length)].id : drawn;
  }
  const m = drawn.match(/^([A-Z]{1,2})(\d{1,4})/);
  if (!m) return drawn;
  const num = Number(m[2]);
  const near = stands
    .map((s) => {
      const c = s.id.match(/^([A-Z]{1,2})(\d{1,4})/);
      return c && c[1] === m[1] ? { id: s.id, num: Number(c[2]) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => Math.abs(a.num - num) - Math.abs(b.num - num));
  return near.length ? near[0].id : drawn;
}

// 'sued' | 'nord' by the gate's pier letter, null when the airport has no south apron piers in its profile
function apronAreaForGate(gates, gate) {
  const letter = (gate || '').trim().charAt(0).toUpperCase();
  if (!letter || !gates?.apronSouth?.length) return null;
  return gates.apronSouth.includes(letter) ? 'sued' : 'nord';
}

// { code: what to say } for every airline we can decode: the profile's names, the radiotelephony callsign wins
function airlineNames(gates, telephony) {
  const out = {};
  for (const [code, entry] of Object.entries(gates?.airlines ?? {})) if (entry.name) out[code] = entry.name;
  return { ...out, ...telephony };
}

module.exports = { readTelephonyFile, parseGate, expandStands, drawGate, snapToStand, apronAreaForGate, airlineNames };

if (require.main === module) {
  const assert = require('node:assert/strict');
  const never = () => 0; // always the first choice
  const gates = {
    airlines: {
      MIX: { name: 'Mixed', gates: ['A1-3', 'H10/S', 'J2-4/N', 'V9/R'] },
      REM: { name: 'Remote', gates: ['V5-6/R'] },
      PIE: { name: 'Pier', gates: ['B', 'B7'] },
      ONLYPIER: { name: 'Only pier', gates: ['K'] },
      HEA: { name: 'Heavy', gates: ['A1-3', 'C5'] },
    },
    superHeavy: ['A54-56', 'B26'],
    apronSouth: ['H', 'J'],
  };
  assert.equal(drawGate(gates, 'xyz', null, false), null, 'unknown airline');
  assert.equal(drawGate(gates, 'MIX', true, false, never), 'H10', 'Schengen flight, both marks present');
  assert.equal(drawGate(gates, 'MIX', false, false, never), 'J2', 'non-Schengen flight');
  assert.equal(drawGate(gates, 'MIX', null, false, never), 'A1', 'origin unknown: everything, remote stand last');
  assert.equal(drawGate(gates, 'REM', null, false, never), 'V5', 'only remote stands: still one');
  assert.equal(drawGate(gates, 'PIE', null, false, never), 'B7', 'a stand beats a bare pier');
  assert.equal(drawGate(gates, 'ONLYPIER', null, false, never), 'K');
  assert.equal(drawGate(gates, 'HEA', null, true, never), 'A54', 'Super-Heavy stand on an own pier');
  assert.equal(drawGate(gates, 'ONLYPIER', null, true, never), 'K', 'no Super-Heavy stand on its piers');
  assert.equal(drawGate(gates, 'HEA', null, false, () => 0.99), 'C5');
  assert.equal(drawGate(gates, 'HEA', null, false, () => 0.4), 'A2', 'a number inside the block');
  assert.deepEqual(expandStands(['A54-56', 'B26']), ['A54', 'A55', 'A56', 'B26']);

  const stands = ['A32', 'A34', 'B7', 'H1'].map((id) => ({ id }));
  assert.equal(snapToStand('A32', stands), 'A32');
  assert.equal(snapToStand('A33', stands), 'A32', 'nearest real stand (the lower one wins a tie)');
  assert.equal(snapToStand('A40', stands), 'A34');
  assert.equal(snapToStand('B', stands, never), 'B7', 'a bare pier becomes one of its stands');
  assert.equal(snapToStand('K', stands), 'K', 'nothing of that pier: unchanged');
  assert.equal(snapToStand('A33', []), 'A33', 'no stands: unchanged');

  assert.equal(apronAreaForGate(gates, 'H12'), 'sued');
  assert.equal(apronAreaForGate(gates, 'A5'), 'nord');
  assert.equal(apronAreaForGate({}, 'A5'), null);
  assert.deepEqual(airlineNames(gates, { PIE: 'PIER AIR' }).PIE, 'PIER AIR');
  assert.equal(airlineNames(gates, {}).REM, 'Remote');
  console.log('gates: ok');
}
