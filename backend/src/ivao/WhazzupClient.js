// Client for IVAO's public Whazzup v2 tracker API.
// Source: https://wiki.ivao.aero/en/home/devops/api/whazuup/file-format-v2
// and .../how-to-retrieve-v2, read 2026-09-12.
//
// Endpoint https://api.ivao.aero/v2/tracker/whazzup is public - "you don't
// have to obtain an additional clearance to use the public files" - unlike
// IVAO's OAuth2 API, which needs a registered application. Confirmed hard
// rule from the docs: fetch at most once every 15s (4x/minute) or risk an IP
// ban, so this polls well above that floor by default.
const { EventEmitter } = require('node:events');

const WHAZZUP_URL = 'https://api.ivao.aero/v2/tracker/whazzup';
const MIN_POLL_MS = 20000;

// Which stations are "likely relevant to a handoff" is the airport profile's call (stationPrefixes: the airport
// itself plus its Center FIR - for Frankfurt EDDF and EDGG, Langen FIR, confirmed as the real FIR prefix by
// VATSIM Germany's "SOPs FIR Langen" documentation structure) - not an exhaustive adjacency list. setAirport()
// below hands them in; until then Frankfurt's.
const DEFAULT_AIRPORT = { icao: 'EDDF', prefixes: ['EDDF', 'EDGG'], configIds: ['25', '07'] };

// Emits 'update' after every actual fetch completes (success or failure) -
// server.js listens for this to broadcast pilot GS/position on the real
// Whazzup cadence, rather than on some separate, arbitrary timer that could
// drift out of sync with when the data genuinely changed.
class WhazzupClient extends EventEmitter {
  constructor({ pollIntervalMs = 30000 } = {}) {
    super();
    this.pollIntervalMs = Math.max(pollIntervalMs, MIN_POLL_MS);
    this.atcs = [];
    this.pilots = new Map(); // callsign -> {groundSpeed, latitude, longitude, altitude, onGround}
    this.atisRunwaySuggestion = null;
    this.atis = null;
    this.lastOkAt = 0; // diagnostics tab: when the tracker last answered
    this.lastError = null;
    this._timer = null;
    this._airport = DEFAULT_AIRPORT;
    this._rawAtcs = []; // the last answer's ATC list, so a new airport shows at once
  }

  // The airport this client looks at: its ICAO code (ATIS), the station prefixes to keep, and the ids of the
  // runway configurations an ATIS text can name (profile.runways.configs[].id). Recomputes from the last answer
  // and announces it like a poll would.
  setAirport({ icao, prefixes, configIds }) {
    this._airport = { icao, prefixes, configIds };
    this._derive(this._rawAtcs);
    this.emit('update');
  }

  // everything that depends on the airport and comes from the ATC part of the answer
  _derive(rawAtcs) {
    const { icao, prefixes, configIds } = this._airport;
    this._rawAtcs = rawAtcs;
    this.atcs = rawAtcs
      .filter((a) => prefixes.some((p) => a.callsign?.startsWith(p)))
      .map((a) => ({
        station: a.callsign,
        freq: a.atcSession?.frequency != null ? a.atcSession.frequency.toFixed(3) : '',
        position: a.atcSession?.position || null,
      }));
    this.atisRunwaySuggestion = detectRunwayConfig(rawAtcs, icao, configIds);
    this.atis = detectAtis(rawAtcs, icao);
  }

  start() {
    this._poll();
    this._timer = setInterval(() => this._poll(), this.pollIntervalMs);
  }

  stop() {
    if (this._timer) clearInterval(this._timer);
  }

  async _poll() {
    try {
      const res = await fetch(WHAZZUP_URL);
      if (!res.ok) throw new Error(`Whazzup HTTP ${res.status}`);
      const data = await res.json();
      const atcs = data?.clients?.atcs || [];
      const pilots = data?.clients?.pilots || [];

      // Field path/type reconfirmed against the official Whazzup v2 docs
      // (wiki.ivao.aero, checked 2026-09-21): atcSession.frequency is a plain
      // JSON number (e.g. 134.675), so toFixed(3) is correct here - the
      // "frequency shows without a decimal point" bug report traces to
      // Aurora's own #ATC/#ATCT instead (FSD-encoded, "25750" for 125.750 -
      // see protocol.js's parseFrequency), not this field.
      this._derive(atcs);

      // Whole-network pilot snapshot (not prefix-filtered like ATC above -
      // a strip's callsign may not obviously relate to the airport's station
      // names, and the 200NM radar filter needs pilots anywhere nearby).
      // Confirmed field names via a live fetch against the real endpoint
      // (2026-09-14): pilot.lastTrack.{groundSpeed,latitude,longitude,altitude,onGround}.
      const nextPilots = new Map();
      for (const p of pilots) {
        if (!p.callsign || !p.lastTrack) continue;
        nextPilots.set(p.callsign, {
          groundSpeed: p.lastTrack.groundSpeed,
          latitude: p.lastTrack.latitude,
          longitude: p.lastTrack.longitude,
          altitude: p.lastTrack.altitude,
          onGround: p.lastTrack.onGround,
        });
      }
      this.pilots = nextPilots;

      this.lastOkAt = Date.now();
      this.lastError = null;
    } catch (err) {
      this.lastError = err.message;
    }
    this.emit('update');
  }

  getAtcList() {
    return this.atcs;
  }

  // Plain object (not a Map - this crosses a Socket.io broadcast boundary,
  // and Maps don't serialize through JSON) keyed by callsign, for every
  // pilot currently on the whole IVAO network - used for live GS display and
  // as the QDM tool's coordinate source (see server.js's whazzup:pilots
  // broadcast).
  getPilotsSnapshot() {
    return Object.fromEntries(this.pilots);
  }

  getAtisRunwaySuggestion() {
    return this.atisRunwaySuggestion;
  }

  // { letter, station, timestamp } of the airport's current ATIS, or null while none is published.
  getAtis() {
    return this.atis;
  }
}

// The airport's ATIS information letter. On IVAO the ATIS hangs on the controller
// station that publishes it (EDDF_APP, EDDF_TWR, ... - a dedicated *_ATIS
// callsign is rare): atis.revision is the letter, atis.lines[0] only names the
// voice server and a real ATIS has its text in a second line (checked against
// the live file: "Frankfurt Information Information BRAVO recorded at 1443z
// EDDF ..." <-> revision "B"). Several stations of the airport may carry one - the
// newest recording wins. Stations without text (default revision, only the
// voice-server line) are ignored.
function detectAtis(atcs, icao = DEFAULT_AIRPORT.icao) {
  const published = atcs
    .filter((a) => a.callsign?.startsWith(icao) && /^[A-Z]$/i.test(a.atis?.revision || '') && (a.atis.lines?.length || 0) > 1)
    .sort((x, y) => String(y.atis.timestamp).localeCompare(String(x.atis.timestamp)));
  const a = published[0];
  return a ? { letter: a.atis.revision.toUpperCase(), station: a.callsign, timestamp: a.atis.timestamp } : null;
}

// Looks for a "RWY 25..."/"RWY 07..." mention in any of the airport's stations' live
// ATIS text (real example from the IVAO docs: "ARR RWY 29 / DEP RWY 29 /
// TRL FL110 / TA 10000ft") and maps it back to the runway configuration it names
// (the profile's config ids - Frankfurt: '25' or '07'; "RWY 26L" is configuration '26').
function detectRunwayConfig(atcs, icao = DEFAULT_AIRPORT.icao, configIds = DEFAULT_AIRPORT.configIds) {
  for (const a of atcs) {
    if (!a.callsign?.startsWith(icao)) continue;
    const lines = a.atis?.lines || [];
    for (const line of lines) {
      const match = line.match(/RWY\s*(\d{2})/i);
      if (match && configIds.includes(match[1])) return match[1];
    }
  }
  return null;
}

module.exports = WhazzupClient;
module.exports.detectAtis = detectAtis;
module.exports.detectRunwayConfig = detectRunwayConfig;

// `node src/ivao/WhazzupClient.js` - offline check of the ATIS letter detection
// against the structure of the live Whazzup file.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const voice = 'ts-1.eu-west-2.ivao.aero/';
  const stn = (callsign, revision, timestamp, text) => ({
    callsign,
    atis: { revision, timestamp, lines: text ? [voice + callsign, text] : [voice + callsign] },
  });
  const live = [
    stn('EDDK_TWR', 'C', '2026-10-14T14:34:28.000Z', 'Köln-Bonn Information CHARLIE ...'),
    stn('EDDF_APP', 'B', '2026-10-14T14:42:46.000Z', 'Frankfurt Information Information BRAVO recorded at 1443z EDDF ...'),
  ];
  assert.deepEqual(detectAtis(live), { letter: 'B', station: 'EDDF_APP', timestamp: '2026-10-14T14:42:46.000Z' }, 'only EDDF stations count');
  assert.equal(detectAtis([stn('EDDF_TWR', 'Z', '2026-10-14T11:31:36.000Z', '')]), null, 'default revision without ATIS text is no ATIS');
  assert.equal(detectAtis([]), null);
  const two = [stn('EDDF_TWR', 'A', '2026-10-14T14:00:00.000Z', 'x'), stn('EDDF_APP', 'B', '2026-10-14T14:30:00.000Z', 'y')];
  assert.equal(detectAtis(two).letter, 'B', 'newest recording wins');
  assert.equal(detectAtis([stn('EDDF_ATIS', 'b', '2026-10-14T14:30:00.000Z', 'y')]).letter, 'B', 'letters are upper-cased');

  // another airport: only its own stations count, and the runway names come from its configurations
  assert.equal(detectAtis(live, 'EDDK').station, 'EDDK_TWR', 'the airport asked for');
  assert.equal(detectAtis(live, 'EDDM'), null, 'a station of another airport is no ATIS');
  const rwy = (callsign, text) => ({ callsign, atis: { lines: [voice + callsign, text] } });
  assert.equal(detectRunwayConfig([rwy('EDDF_TWR', 'ARR RWY 25R / DEP RWY 25C')]), '25');
  assert.equal(detectRunwayConfig([rwy('EDDF_TWR', 'RWY 07L')]), '07');
  assert.equal(detectRunwayConfig([rwy('EDDF_TWR', 'RWY 29')]), null, 'not one of the configurations');
  assert.equal(detectRunwayConfig([rwy('EDDM_TWR', 'DEP RWY 26L')], 'EDDM', ['26', '08']), '26');
  assert.equal(detectRunwayConfig([rwy('EDDM_TWR', 'RWY 08R')], 'EDDM', ['26', '08']), '08');
  assert.equal(detectRunwayConfig([rwy('EDDF_TWR', 'RWY 25R')], 'EDDM', ['26', '08']), null, 'only the own airport speaks');

  // setAirport recomputes from the last answer
  const client = new WhazzupClient();
  const atcs = [
    { callsign: 'EDDM_TWR', atcSession: { frequency: 118.7 }, atis: { revision: 'C', timestamp: '2026-10-14T14:00:00.000Z', lines: [voice, 'RWY 26L'] } },
    { callsign: 'EDMM_CTR', atcSession: { frequency: 132.2 } },
    { callsign: 'EDDF_TWR', atcSession: { frequency: 119.9 } },
  ];
  client._derive(atcs);
  assert.deepEqual(client.getAtcList().map((s) => s.station), ['EDDF_TWR'], 'Frankfurt until told otherwise');
  let updates = 0;
  client.on('update', () => (updates += 1));
  client.setAirport({ icao: 'EDDM', prefixes: ['EDDM', 'EDMM'], configIds: ['26', '08'] });
  assert.deepEqual(client.getAtcList().map((s) => s.station), ['EDDM_TWR', 'EDMM_CTR']);
  assert.equal(client.getAtis().letter, 'C');
  assert.equal(client.getAtisRunwaySuggestion(), '26');
  assert.equal(updates, 1, 'the new airport is announced');
  console.log('WhazzupClient.js: ATIS checks ok');
}
