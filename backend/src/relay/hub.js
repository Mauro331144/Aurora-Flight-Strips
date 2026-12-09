// Sync hub (README "Abgleich zwischen Lotsen"): the shared ground-status state of an airport, one room per
// ICAO code. Connectors (sync.js) join with the team key, get the whole state, then every change of one is
// passed to the others. Last write wins - by arrival here. Only whitelisted fields are kept (cleanFields),
// nothing is stored on disk: after a restart the connectors send their outbox/changes again.
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');
const { CALLSIGN, cleanFields } = require('../sync');

const TTL_MS = 6 * 3600 * 1000; // a callsign untouched for this long is forgotten (the flight is long gone)
const MAX_PER_ROOM = 3000;
const HELLO_MS = 5000;

function createHub({ key }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const rooms = new Map(); // airport -> { strips: Map(callsign -> { fields, at }), members: Set(ws) }
  const keyHash = crypto.createHash('sha256').update(key).digest();
  const keyOk = (given) => typeof given === 'string' && crypto.timingSafeEqual(crypto.createHash('sha256').update(given).digest(), keyHash);

  const room = (airport) => {
    if (!rooms.has(airport)) rooms.set(airport, { strips: new Map(), members: new Set() });
    return rooms.get(airport);
  };
  const broadcast = (r, msg, except) => {
    const text = JSON.stringify(msg);
    for (const m of r.members) if (m !== except && m.readyState === 1) m.send(text);
  };
  const prune = (r) => {
    const cutoff = Date.now() - TTL_MS;
    for (const [callsign, s] of r.strips) if (s.at < cutoff) r.strips.delete(callsign);
    // over the cap (a flood): the oldest go first - Map keeps insertion order, re-set below keeps it fresh
    for (const callsign of r.strips.keys()) {
      if (r.strips.size <= MAX_PER_ROOM) break;
      r.strips.delete(callsign);
    }
  };

  wss.on('connection', (ws) => {
    let r = null;
    const helloTimer = setTimeout(() => ws.close(4408, 'hello'), HELLO_MS);
    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return ws.close(4400, 'json');
      }
      if (!r) {
        if (msg.t !== 'hello' || !/^[A-Z]{4}$/.test(String(msg.airport))) return ws.close(4400, 'hello');
        if (!keyOk(msg.key)) return ws.close(4401, 'key');
        clearTimeout(helloTimer);
        r = room(msg.airport);
        prune(r);
        const strips = {};
        for (const [callsign, s] of r.strips) strips[callsign] = s.fields;
        ws.send(JSON.stringify({ t: 'welcome', strips, peers: r.members.size }));
        r.members.add(ws);
        broadcast(r, { t: 'peers', n: r.members.size - 1 }, ws);
        ws.send(JSON.stringify({ t: 'peers', n: r.members.size - 1 }));
        return;
      }
      const fields = cleanFields(msg.fields);
      if (msg.t !== 'set' || !CALLSIGN.test(String(msg.callsign)) || !Object.keys(fields).length) return;
      const old = r.strips.get(msg.callsign);
      r.strips.delete(msg.callsign); // re-insert: newest last
      r.strips.set(msg.callsign, { fields: { ...old?.fields, ...fields }, at: Date.now() });
      if (r.strips.size > MAX_PER_ROOM) prune(r);
      broadcast(r, { t: 'set', callsign: msg.callsign, fields }, ws);
    });
    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (!r) return;
      r.members.delete(ws);
      broadcast(r, { t: 'peers', n: r.members.size - 1 });
    });
    ws.on('error', () => {});
  });

  return {
    handleUpgrade: (req, socket, head) => wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req)),
    close: () => {
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}

module.exports = { createHub };
