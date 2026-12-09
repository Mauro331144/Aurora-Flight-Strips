// Ground-status sync between connectors (README "Abgleich zwischen Lotsen"). Every controller has his own
// Aurora and his own connector, so a flag set on one (TAXI, the intersection, ...) never reached the
// others - Aurora carries only the gate. The relay's hub (relay/hub.js) holds the shared state of an
// airport; each connector joins it with this client (SYNC_URL, SYNC_KEY, SYNC_AIRPORT) and exchanges
// ONLY the fields below, last write wins, by callsign.
const SHARED_FIELDS = {
  clearance: 'bool',
  startup: 'bool',
  pushback: 'bool',
  pushbackDetail: 'text', // "BAA3", "North"
  taxi: 'bool',
  taxiIntersection: 'intersection', // "S2", "W10" or '' (none)
  lineup: 'bool',
  takeoff: 'bool',
  crossingPoint: 'text', // Apron <-> Tower: the requested/approved crossing point
  crossingStatus: 'crossing', // null | 'requested' | 'approved'
};
const CALLSIGN = /^[A-Z0-9_-]{1,12}$/;
// One taxiway letter and up to two digits. Which letters an airport really has is the profile's business (the
// frontend only offers those); the hub serves every airport, so it only checks the shape.
const INTERSECTION = /^([A-Z]\d{0,2})?$/;

// The valid shared fields out of anything (a local patch, a message from the network) - nothing else gets through.
function cleanFields(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const [name, kind] of Object.entries(SHARED_FIELDS)) {
    if (!Object.hasOwn(input, name)) continue;
    const v = input[name];
    if (kind === 'bool' && typeof v === 'boolean') out[name] = v;
    else if (kind === 'text' && typeof v === 'string' && v.length <= 12) out[name] = v;
    else if (kind === 'crossing' && (v === null || v === 'requested' || v === 'approved')) out[name] = v;
    else if (kind === 'intersection' && typeof v === 'string' && INTERSECTION.test(v)) out[name] = v;
  }
  return out;
}
const hasFields = (o) => Object.keys(o).length > 0;

// url: ws(s)://host/hub. onRemote(callsign, fields): another controller's change - or, right after (re)connecting,
// the hub's whole state. A change made while offline is sent once the connection is back (after the hub's state).
function createSyncClient({ url, key, airport = 'EDDF', onRemote, log = () => {} }) {
  let ws = null;
  let timer = null;
  let retryMs = 1000;
  let stopped = false;
  const outbox = new Map(); // callsign -> fields not yet sent
  const state = { connected: false, peers: 0, lastAt: 0 };

  function connect() {
    if (stopped) return;
    ws = new WebSocket(url);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key, airport, v: 1 }));
    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        retryMs = 1000;
        state.connected = true;
        state.peers = msg.peers ?? 0;
        log(`verbunden (${airport}, ${state.peers} weitere)`);
        for (const [callsign, fields] of Object.entries(msg.strips || {})) {
          const clean = cleanFields(fields);
          if (CALLSIGN.test(callsign) && hasFields(clean)) onRemote(callsign, clean);
        }
        for (const [callsign, fields] of outbox) ws.send(JSON.stringify({ t: 'set', callsign, fields }));
        outbox.clear();
      } else if (msg.t === 'set') {
        const clean = cleanFields(msg.fields);
        if (CALLSIGN.test(String(msg.callsign)) && hasFields(clean)) {
          state.lastAt = Date.now();
          onRemote(msg.callsign, clean);
        }
      } else if (msg.t === 'peers') {
        state.peers = msg.n ?? 0;
      }
    };
    ws.onclose = (event) => {
      if (state.connected) log(`getrennt (${event.code}) - neuer Versuch in ${Math.round(retryMs / 1000)} s`);
      else if (event.code === 4401) log('Hub lehnt den Schlüssel (SYNC_KEY) ab');
      state.connected = false;
      state.peers = 0;
      ws = null;
      if (!stopped) timer = setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, 30000);
    };
    ws.onerror = () => {}; // onclose follows
  }

  return {
    start: connect,
    stop() {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    },
    // a local change of shared fields (anything else in `patch` is ignored)
    send(callsign, patch) {
      const fields = cleanFields(patch);
      if (!hasFields(fields) || !CALLSIGN.test(callsign)) return;
      if (state.connected && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'set', callsign, fields }));
      else outbox.set(callsign, { ...outbox.get(callsign), ...fields });
    },
    status: () => ({ ...state }),
  };
}

module.exports = { SHARED_FIELDS, CALLSIGN, cleanFields, createSyncClient };

// `node src/sync.js` - fields, and the whole thing against a real hub.
if (require.main === module) {
  (async () => {
    const assert = require('node:assert/strict');
    const http = require('node:http');
    const { createHub } = require('./relay/hub');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // fields: only valid ones through
    assert.deepEqual(cleanFields({ taxi: true, taxiIntersection: 'S2', runway: '25C', archived: true }), { taxi: true, taxiIntersection: 'S2' });
    assert.deepEqual(cleanFields({ taxi: 'yes', taxiIntersection: '9X', pushbackDetail: 'x'.repeat(13), startup: 1 }), {}, 'wrong types and values');
    assert.equal(cleanFields({ taxiIntersection: 'X9' }).taxiIntersection, 'X9', 'any airport has its own letters: only the shape is checked here');
    assert.deepEqual(cleanFields({ taxiIntersection: '' }), { taxiIntersection: '' }, 'clearing the intersection is a value');
    for (const ok of ['M', 'W10', 'S']) assert.equal(cleanFields({ taxiIntersection: ok }).taxiIntersection, ok);
    for (const bad of ['S123', '2', 's2', 'MM']) assert.deepEqual(cleanFields({ taxiIntersection: bad }), {}, bad);
    assert.deepEqual(cleanFields({ crossingPoint: 'M8', crossingStatus: 'requested' }), { crossingPoint: 'M8', crossingStatus: 'requested' });
    assert.deepEqual(cleanFields({ crossingStatus: null }), { crossingStatus: null }, 'null resets the status');
    assert.deepEqual(cleanFields({ crossingStatus: 'denied' }), {}, 'unknown status');
    assert.deepEqual(cleanFields(null), {});
    assert.deepEqual(cleanFields(JSON.parse('{"__proto__": {"taxi": true}}')), {}, 'no prototype tricks');

    // against a real hub
    const KEY = 'k'.repeat(16);
    const server = http.createServer();
    const hub = createHub({ key: KEY });
    server.on('upgrade', (req, socket, head) => hub.handleUpgrade(req, socket, head));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `ws://127.0.0.1:${server.address().port}`;
    const got = { a: [], b: [], c: [] };
    const make = (name, extra = {}) => createSyncClient({ url, key: KEY, airport: 'EDDF', onRemote: (cs, f) => got[name].push([cs, f]), ...extra });

    const a = make('a');
    const b = make('b');
    a.start();
    b.start();
    await sleep(300);
    assert.equal(a.status().connected && b.status().connected, true);

    a.send('DLH400', { taxi: true, taxiIntersection: 'S2', runway: '25C' });
    await sleep(150);
    assert.deepEqual(got.b, [['DLH400', { taxi: true, taxiIntersection: 'S2' }]], 'B gets it, without the unshared field');
    assert.deepEqual(got.a, [], 'A does not get its own change back');
    b.send('DLH400', { taxi: false, taxiIntersection: '' });
    await sleep(150);
    assert.deepEqual(got.a, [['DLH400', { taxi: false, taxiIntersection: '' }]], 'and the other way round');

    // a controller who joins later gets the state (merged: the last value of every field)
    const c = make('c');
    c.start();
    await sleep(300);
    assert.deepEqual(got.c, [['DLH400', { taxi: false, taxiIntersection: '' }]], 'late joiner: the hub state');
    assert.ok(a.status().peers >= 2, 'peers are counted');

    // another airport is a different room
    const other = make('d', { airport: 'EDDM' });
    got.d = [];
    other.start();
    await sleep(300);
    assert.deepEqual(got.d, [], 'EDDM does not see EDDF');
    other.stop();

    // wrong key: refused, nothing arrives
    const bad = createSyncClient({ url, key: 'x'.repeat(16), airport: 'EDDF', onRemote: () => assert.fail('a wrong key must not receive anything') });
    bad.start();
    await sleep(300);
    assert.equal(bad.status().connected, false);
    bad.stop();

    // offline: the change waits and goes out after reconnecting
    a.stop();
    const off = make('a2');
    got.a2 = [];
    off.send('BAW16', { startup: true }); // not connected yet
    off.start();
    await sleep(400);
    assert.ok(got.b.some(([cs, f]) => cs === 'BAW16' && f.startup === true), 'sent after connecting');

    for (const x of [b, c, off]) x.stop();
    hub.close();
    server.close();
    console.log('sync: ok');
    process.exit(0);
  })();
}
