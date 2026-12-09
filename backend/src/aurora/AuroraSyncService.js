const { EventEmitter } = require('events');
const {
  COMMANDS,
  FLIGHT_PLAN_FIELDS,
  TRAFFIC_POSITION_FIELDS,
  parseRecord,
  parseAtcList,
  parseBaylist,
} = require('./protocol');

// A flight plan read once at first sight goes stale: pilots on IVAO often
// connect first and file (or amend) the plan afterwards. A strip whose arrival
// was still empty then stayed off both boards for good - "ein Flug nach
// Frankfurt tauchte nicht automatisch auf". Strips missing departure or
// arrival are re-read every PLAN_RETRY_MS, complete plans every
// PLAN_REFRESH_MS (amendments).
const PLAN_RETRY_MS = 20000;
const PLAN_REFRESH_MS = 300000;

// Every position sweep polls the strips a controller is looking at (assumed by
// me, or non-archived EDDF traffic that is airborne/moving) plus the
// IDLE_PER_SWEEP least recently polled of the rest (parked, far away). Aurora
// has no bulk #TRPOS and the client sends at most 4 commands/s, so a sweep over
// ALL known strips takes ~0.3s per strip - 12-20s per update on a busy evening,
// which is what made the live altitude/speed "zu träge".
const IDLE_PER_SWEEP = 5;
// ...but a fixed 5 left a parked aircraft (a departure at its gate, a landed one) unpolled for minutes on
// a busy evening - and a hand-over TO this station shows up only in that aircraft's own #TRPOS. The
// share grows with the number of idle strips so each one comes round about every IDLE_ROTATION_SWEEPS
// sweeps, up to IDLE_MAX_PER_SWEEP (a longer sweep makes the live altitude/speed of the moving ones lag).
const IDLE_ROTATION_SWEEPS = 6;
const IDLE_MAX_PER_SWEEP = 15;

// A strip this station let go of (released or handed off - server.js stamps
// `hiddenAt`) is polled ahead of the rest of the idle ones for this long: a
// hand-back by another controller shows up in #TRPOS, and an archived strip
// would otherwise wait its turn in the idle rotation (tens of seconds on a busy
// evening) before the board could bring it back.
const HANDBACK_WATCH_MS = 60 * 60 * 1000;

// Station names compare exactly (assumed/next station against the own callsign): one canonical spelling,
// trimmed and upper case, however Aurora writes it.
const canonStation = (name) => String(name ?? '').trim().toUpperCase();

// Orchestrates the poll loop against Aurora (it has no push events) and exposes
// the strip-editing actions the frontend triggers. Emits 'stripUpdated' / 'stripRemoved'
// which server.js forwards to all connected iPads over Socket.io.
class AuroraSyncService extends EventEmitter {
  // airportIcao: () => the airport this station works for (the airport profile; Frankfurt until told otherwise)
  constructor(client, store, waypointIndex, { trafficIntervalMs, positionIntervalMs, airportIcao = () => 'EDDF' }) {
    super();
    this.client = client;
    this.store = store;
    this.waypointIndex = waypointIndex;
    this.trafficIntervalMs = trafficIntervalMs;
    this.positionIntervalMs = positionIntervalMs;
    this.airportIcao = airportIcao;
    this.ownCallsign = null; // set by server.js once #CONN answered - "assumed by me" strips are polled first
    this._planFetchedAt = new Map(); // callsign -> ms of the last #FP read
    this._polledAt = new Map(); // callsign -> ms of the last #TRPOS read
    // What the settings menu's diagnostics tab shows (server.js buildDiag): when
    // each loop last got a real answer from Aurora, and what the last position
    // sweep cost.
    this.stats = { lastTrafficAt: 0, trafficCount: 0, lastPositionAt: 0, lastPlanAt: 0, sweep: { at: 0, ms: 0, polled: 0 } };
    this._trafficTimer = null;
    this._positionTimer = null;
    // Re-entrancy guards for the two setInterval-driven sweeps below - see
    // _syncPositions' comment for why these are load-bearing, not defensive
    // paranoia.
    this._trafficSyncing = false;
    this._positionsSyncing = false;
  }

  start() {
    this.client.on('connected', () => {
      this._syncTraffic();
      this._trafficTimer = setInterval(() => this._syncTraffic(), this.trafficIntervalMs);
      this._schedulePositions(0);
    });

    this.client.on('disconnected', () => {
      clearInterval(this._trafficTimer);
      clearTimeout(this._positionTimer);
    });
  }

  // One sweep after the other: the next one starts positionIntervalMs after
  // the previous one STARTED - or right away when that sweep took longer. A
  // fixed setInterval skipped every tick that fell inside a running sweep, so
  // the real cycle was always a multiple of the interval: 4s for an 8-strip
  // sweep that takes 2.2s.
  _schedulePositions(delayMs) {
    clearTimeout(this._positionTimer);
    this._positionTimer = setTimeout(async () => {
      const started = Date.now();
      await this._syncPositions();
      if (this.client.connected) this._schedulePositions(Math.max(0, this.positionIntervalMs - (Date.now() - started)));
    }, delayMs);
  }

  async _syncTraffic() {
    // See _syncPositions' comment - same overlapping-sweep hazard applies
    // here (a busy first tick with many newly-added callsigns, each costing
    // 2 sequential round-trips, can run past the next trafficIntervalMs
    // tick), just with a smaller usual blast radius since `added` is
    // normally short.
    if (this._trafficSyncing) return;
    // Fourth live-test round's additional hardening: even with every loop
    // re-entrancy-guarded against itself (third round), a *different* loop's
    // backlog could still make this tick's own #TR wait its turn in
    // AuroraClient's shared queue. Skipping outright when the queue's
    // already busy means a slow period degrades to "this tick didn't run",
    // never to "piles up behind a stranger's backlog" - the next tick tries
    // again on its own schedule regardless.
    if (this.client.isBusy()) return;
    this._trafficSyncing = true;
    try {
      const parts = await this.client.send(COMMANDS.TRAFFIC_IN_RANGE);
      const callsigns = parts.slice(1).filter(Boolean);
      this.stats.lastTrafficAt = Date.now();
      this.stats.trafficCount = callsigns.length;
      const known = this.store.knownCallsigns();

      const added = callsigns.filter((c) => !known.includes(c));
      const removed = known.filter((c) => !callsigns.includes(c));

      for (const callsign of added) {
        await this.fetchFlightPlan(callsign);
        await this._fetchPosition(callsign);
      }
      removed.forEach((callsign) => {
        this.store.remove(callsign);
        this.emit('stripRemoved', callsign);
      });
      await this._refreshOneFlightPlan();
    } catch (err) {
      this.emit('syncError', err);
    } finally {
      this._trafficSyncing = false;
    }
  }

  // At most one overdue plan per traffic tick (two queue slots - it can't
  // starve the position sweeps); strips with an incomplete plan go first.
  async _refreshOneFlightPlan() {
    const now = Date.now();
    const incomplete = (s) => !s.departure || !s.arrival;
    const due = this.store
      .all()
      .filter((s) => now - (this._planFetchedAt.get(s.callsign) ?? 0) >= (incomplete(s) ? PLAN_RETRY_MS : PLAN_REFRESH_MS));
    const next = due.find(incomplete) ?? due[0];
    if (next) await this.fetchFlightPlan(next.callsign);
  }

  // Public so the frontend's "Flight Plan Quick-View" button can force a fresh
  // read (flight plans can be amended mid-flight; the initial fetch on first
  // sighting could otherwise go stale for the life of the strip).
  async fetchFlightPlan(callsign) {
    this._planFetchedAt.set(callsign, Date.now()); // also when #FP fails - the retry cadence is spaced from this attempt
    try {
      const parts = await this.client.send(COMMANDS.FLIGHT_PLAN, [callsign]);
      const record = parseRecord(FLIGHT_PLAN_FIELDS, parts.slice(2));
      // Third live-test round's "missing outbound" report: the frontend's
      // inbound/outbound split is a plain `=== 'EDDF'` check (both boards
      // and the gate-auto-detection loop below) - only ever tested against
      // the mock server's clean, controlled fixture data before now, never
      // against a real Aurora session's actual #FP response. Normalizing
      // departure/arrival once here, at ingestion, means every consumer of
      // this field gets a clean value for free instead of each comparison
      // site needing its own defensive trim/uppercase (and each one being a
      // separate place this exact bug could silently recur).
      if (typeof record.departure === 'string') record.departure = record.departure.trim().toUpperCase();
      if (typeof record.arrival === 'string') record.arrival = record.arrival.trim().toUpperCase();
      // Flight rules are I/V/Y/Z (ICAO 8a); "S" etc. is the type of flight
      // (8b) - a different field. Real Aurora sends them as two fields, rules
      // first (see protocol.js's FLIGHT_PLAN_FIELDS). The first-letter
      // isolation stays as a guard for a combined "I-S"/"IS" token, and the
      // warning logs anything else so it's diagnosable instead of guessed at.
      if (typeof record.flightRules === 'string') {
        const raw = record.flightRules;
        record.flightRules = raw.trim().charAt(0).toUpperCase();
        // An empty rule is "no plan yet" (retried every PLAN_RETRY_MS), not unexpected data.
        if (raw.trim() && !['I', 'V', 'Y', 'Z'].includes(record.flightRules)) {
          console.warn(`[flightplan] ${callsign} unexpected flightRules raw="${raw}" flightType="${record.flightType}"`);
        }
      }
      // A re-read (see PLAN_REFRESH_MS) must never blank a plan we already
      // know: an empty answer (Aurora right after its restart, a glitch)
      // would drop the strip off the board until the next re-read.
      const known = this.store.get(callsign);
      const blanked = Boolean(known?.arrival) && !record.departure && !record.arrival;
      if (!blanked) {
        this.store.upsertFlightPlan(callsign, record);
        this.waypointIndex.ingestRoute(record.route);
        this.emit('stripUpdated', this.store.get(callsign));
      }
      this.stats.lastPlanAt = Date.now();
    } catch (err) {
      this.emit('syncError', err);
    }

    try {
      const pathParts = await this.client.send(COMMANDS.ROUTE_FIXES_REMAINING, [callsign]);
      const fixes = pathParts.slice(2);
      this.waypointIndex.ingestPath(fixes);
      // Fixes alternate FIX, ETO, FIX, ETO, ... - the last ETO is this
      // flight's estimated time at its final named point. Aurora has no
      // direct "minutes to touchdown" field; the frontend's inbound
      // 30-minute visibility filter uses this as the closest real substitute
      // (see the frontend's utils/boardFilter.js withinInboundWindow).
      const lastEto = fixes[fixes.length - 1];
      if (lastEto) {
        this.store.upsertFlightPlan(callsign, { lastFixEto: lastEto });
        this.emit('stripUpdated', this.store.get(callsign));
      }
    } catch {
      // Optional enrichment only - not every aircraft will have a resolvable path yet.
    }
  }

  async _fetchPosition(callsign) {
    this._polledAt.set(callsign, Date.now());
    try {
      const parts = await this.client.send(COMMANDS.TRAFFIC_POSITION, [callsign]);
      const record = parseRecord(TRAFFIC_POSITION_FIELDS, parts.slice(2));
      record.assumedStation = canonStation(record.assumedStation);
      record.nextStation = canonStation(record.nextStation);
      this.stats.lastPositionAt = Date.now();
      const changed = this.store.upsertPosition(callsign, record);
      if (changed) this.emit('stripUpdated', this.store.get(callsign));
    } catch (err) {
      // An explicit Aurora-side rejection (as opposed to a timeout or a
      // dropped connection, neither of which says anything about this
      // particular callsign) means Aurora no longer has position data for
      // it - almost always because it left range/disconnected between this
      // poll and the last #TR sweep that confirmed it (_syncTraffic runs on
      // its own independent timer, see class comment). Pruning it here
      // rather than waiting for the next #TR sweep to notice stops it
      // silently re-erroring on every single position tick until then -
      // this is the second live-test round's live-reported
      // "@ERR;#TRPOS;<callsign>;Incomplete data in command": #TRPOS's own
      // argument shape (CALLSIGN only) is already correct per the official
      // protocol doc, this was never a malformed-command bug.
      if (err.message.startsWith('Aurora error response:') && this.store.get(callsign)) {
        this.store.remove(callsign);
        this.emit('stripRemoved', callsign);
      }
      this.emit('syncError', err);
    }
  }

  // Guarded against overlapping sweeps: positionIntervalMs defaults to
  // 2000ms, but AuroraClient rate-limits sends to one per minSendIntervalMs
  // (250ms) - a sweep over as few as ~8 known callsigns already takes longer
  // than the interval to drain even before counting real Aurora round-trip
  // latency. Without this guard, setInterval doesn't wait for the previous
  // async callback to finish, so a busy traffic period stacks a fresh full
  // sweep's worth of #TRPOS commands onto AuroraClient's queue every single
  // tick, forever, with no backpressure - an ever-growing backlog that
  // starves out unrelated commands queued behind it (this is what was
  // actually behind the second live-test round's reported "#BAY & #ATCT
  // Timeout": both commands are correct and fast once Aurora sees them, they
  // were simply stuck waiting in an unbounded queue). Skipping a tick when
  // the previous sweep is still running makes the real cadence "however long
  // one sweep actually takes", which self-adjusts to traffic volume instead
  // of guessing at a bigger fixed interval.
  async _syncPositions() {
    if (this._positionsSyncing) return;
    // See _syncTraffic's comment on the same check - fourth round.
    if (this.client.isBusy()) return;
    this._positionsSyncing = true;
    const started = Date.now();
    try {
      const plan = this._positionPlan();
      for (const callsign of plan) {
        await this._fetchPosition(callsign);
      }
      this.stats.sweep = { at: Date.now(), ms: Date.now() - started, polled: plan.length };
    } finally {
      this._positionsSyncing = false;
    }
  }

  // Which callsigns this sweep polls - see IDLE_PER_SWEEP. A strip with no
  // position yet (onGround unknown) counts as moving.
  _positionPlan() {
    const own = this.ownCallsign;
    const mine = (s) => Boolean(own) && s.assumedStation === own;
    // handed to this station by another controller: it only shows in that aircraft's #TRPOS
    const offered = (s) => Boolean(own) && s.nextStation === own && Boolean(s.assumedStation) && s.assumedStation !== own;
    const home = this.airportIcao();
    const watched = (s) => !s.archived && (s.arrival === home || s.departure === home || Boolean(s.boardOverride));
    const moving = (s) => s.onGround !== '1' || Number(s.speed) > 0;
    const now = Date.now();
    const letGoRecently = (s) => Boolean(s.archived) && now - (s.hiddenAt ?? 0) < HANDBACK_WATCH_MS;
    const all = this.store.all();
    const hot = all.filter((s) => mine(s) || offered(s) || (watched(s) && moving(s)));
    const idle = all
      .filter((s) => !hot.includes(s))
      .sort(
        (a, b) =>
          Number(letGoRecently(b)) - Number(letGoRecently(a)) ||
          (this._polledAt.get(a.callsign) ?? 0) - (this._polledAt.get(b.callsign) ?? 0)
      );
    const idleShare = Math.min(IDLE_MAX_PER_SWEEP, Math.max(IDLE_PER_SWEEP, Math.ceil(idle.length / IDLE_ROTATION_SWEEPS)));
    return [...hot, ...idle.slice(0, idleShare)].map((s) => s.callsign);
  }

  // The frontend asks for this right when a strip's squawk is being judged
  // (PUSH) - the sweep above may not have reached a parked aircraft for a while.
  async refreshPosition(callsign) {
    await this._fetchPosition(callsign);
  }

  async setAltitude(callsign, value) {
    const parts = await this.client.send(COMMANDS.SET_ALTITUDE_LABEL, [callsign, value]);
    this.store.upsertPosition(callsign, { altitudeLabel: parts[2] });
    this.emit('stripUpdated', this.store.get(callsign));
  }

  async setSpeed(callsign, value) {
    const parts = await this.client.send(COMMANDS.SET_SPEED_LABEL, [callsign, value]);
    this.store.upsertPosition(callsign, { speedLabel: parts[2] });
    this.emit('stripUpdated', this.store.get(callsign));
  }

  async setWaypoint(callsign, value) {
    const parts = await this.client.send(COMMANDS.SET_WAYPOINT_LABEL, [callsign, value]);
    this.store.upsertPosition(callsign, { waypointLabel: parts[2] });
    this.emit('stripUpdated', this.store.get(callsign));
    this.waypointIndex.ingestToken(parts[2]);
  }

  // Gate label (#LBGTE) - what makes a gate labelled in this tool visible to the
  // other users of it (strips/gateSync.js). Not yet confirmed against a real
  // Aurora (the doc names no arguments): a refusal reaches the controller as
  // Aurora's own error text. Never creates a strip for an unknown callsign.
  async setGate(callsign, gate) {
    const parts = await this.client.send(COMMANDS.SET_GATE_LABEL, [callsign, gate]);
    if (!this.store.get(callsign)) return;
    this.store.upsertPosition(callsign, { assignedGate: parts[2] ?? gate });
    this.emit('stripUpdated', this.store.get(callsign));
  }

  async requestSquawk(callsign) {
    const parts = await this.client.send(COMMANDS.GENERATE_SQUAWK, [callsign]);
    const squawk = parts[2];
    this.store.upsertPosition(callsign, { ssrLabel: squawk });
    this.emit('stripUpdated', this.store.get(callsign));
    return squawk;
  }

  // Assume/Release/Transfer responses just echo success with no extra data, so
  // we immediately re-poll the position record afterwards rather than guess
  // the new assumedStation/nextStation locally - Aurora is the source of truth.
  async assumeTraffic(callsign) {
    await this.client.send(COMMANDS.ASSUME_TRAFFIC, [callsign]);
    await this._fetchPosition(callsign);
  }

  async releaseTraffic(callsign) {
    await this.client.send(COMMANDS.RELEASE_TRAFFIC, [callsign]);
    await this._fetchPosition(callsign);
  }

  // Re-confirmed against the official protocol doc for the second live-test
  // round's "#TRPOS Syntax-Fehler" report (which described this as the
  // Transfer command and expected a frequency argument): #TRTR's documented
  // arguments are CALLSIGN;STATION only, no frequency field at all - this
  // call already matches that exactly. The report's actual reproduction
  // (the literal error text "@ERR;#TRPOS;...") names #TRPOS, Aurora's
  // per-callsign position poll (see _fetchPosition/_syncPositions), not this
  // method - the two got conflated by name ("Transfer traffic" vs. the "TR"
  // prefix in "TRaffic POSition"). See _syncPositions' comment for the real
  // fix.
  async transferTraffic(callsign, station) {
    // Backstop behind TransferControl.jsx's own client-side guard - never
    // fire #TRTR with a blank station, the one field it actually sends
    // (CALLSIGN;STATION per the official doc, no frequency argument at
    // all). AuroraClient.send()'s own arg validation deliberately lets a
    // plain empty string through (legitimate for clearing a label field),
    // so a blank station needs its own explicit check here rather than
    // relying on that generic validation to catch it.
    if (!station || !station.trim()) {
      throw new Error(`Refusing to transfer ${callsign}: no target station given`);
    }
    await this.client.send(COMMANDS.TRANSFER_TRAFFIC, [callsign, station]);
    await this._fetchPosition(callsign);
  }

  // Centers/selects the aircraft on Aurora's own radar display - a pure
  // side effect on the controller's screen, no strip data changes.
  async locateTraffic(callsign) {
    await this.client.send(COMMANDS.ZOOM_SELECT_TRAFFIC, [callsign], {
      acceptCodes: [COMMANDS.ZOOM_SELECT_TRAFFIC, '#ZTR'],
    });
  }

  async sendTextMacro(callsign, text) {
    await this.client.send(COMMANDS.SEND_PRIVATE_MESSAGE, [callsign, text]);
  }

  // Raw Aurora read - merges "everyone online" (#ATC) with the controller's
  // own curated transfer list (#ATCT) rather than picking one, since the spec
  // asks for both and neither alone is clearly "the" neighbor list. Called
  // only from server.js's background poll now (see neighborAtcIntervalMs) -
  // the Transfer popover and COORD form used to call this fresh on every
  // open, which meant every dropdown tap waited on a live Aurora round-trip;
  // they now read a pre-fetched cache instead so opening one is instant.
  //
  // Frequency always comes from #ATC (live "everyone online"), even for a
  // station that's also in #ATCT - the transfer list is a controller's own
  // curated shortcut list, and nothing in the protocol doc says its
  // frequency field is kept live-updated rather than fixed to whatever it
  // was when added; #ATC's is unambiguously "who's online right now, on
  // what". Only the inTransferList flag/membership comes from #ATCT. This
  // is the fix for the first live-test's "Next ATC still shows wrong
  // frequencies" report - the merge previously took #ATCT's frequency
  // whenever a station appeared in both lists.
  async fetchNeighborAtc() {
    const [allParts, transferParts] = await Promise.all([
      this.client.send(COMMANDS.ATC_IN_RANGE),
      this.client.send(COMMANDS.ATC_TRANSFER_LIST),
    ]);
    const transferList = parseAtcList(transferParts.slice(1));
    const transferStations = new Set(transferList.map((e) => e.station));
    const all = parseAtcList(allParts.slice(1));

    const inTransferList = all
      .filter((e) => transferStations.has(e.station))
      .map((e) => ({ ...e, inTransferList: true }));
    const others = all
      .filter((e) => !transferStations.has(e.station))
      .map((e) => ({ ...e, inTransferList: false }));

    // A station #ATCT names but #ATC doesn't currently list at all (should
    // be rare - the transfer list is meant to be a subset of "online" - but
    // failing open here beats silently dropping a configured transfer
    // target) falls back to #ATCT's own record, frequency included.
    const atcOnlyStations = new Set(all.map((e) => e.station));
    const transferOnly = transferList
      .filter((e) => !atcOnlyStations.has(e.station))
      .map((e) => ({ ...e, inTransferList: true }));

    return [...inTransferList, ...transferOnly, ...others];
  }

  // Own connected station callsign (e.g. "EDDF_S_TWR") - used for auto ATC
  // Position detection and for telling "assumed by me" apart from "assumed
  // by someone else" (see server.js/App.jsx). Previously deliberately
  // unused throughout this codebase over a documentation inconsistency: the
  // official protocol doc's own response-code column for #CONN literally
  // reads "#CTRL;CALLSIGN" instead of echoing #CONN like every other command
  // - almost certainly a copy-paste slip in the doc, but since it's the only
  // command whose real response code isn't verified against a real Aurora
  // session, acceptCodes covers both rather than gambling on which one the
  // doc got wrong (same defensive pattern as #ZSTR/#ZTR below).
  async getOwnCallsign() {
    const parts = await this.client.send(COMMANDS.RETURN_CONNECTED_CALLSIGN, [], {
      acceptCodes: [COMMANDS.RETURN_CONNECTED_CALLSIGN, '#CTRL'],
    });
    return canonStation(parts[1]) || null;
  }

  // The doc's response is "#METAR;Metardata" - the METAR text right after the
  // command code, NOT "#METAR;ICAO;text". The old slice(2) cut the whole
  // METAR off, so on real Aurora this returned '' every time (the LVP check
  // included - it never saw a METAR). A bare ICAO field in front of the text
  // is tolerated in case some Aurora version adds one.
  async requestMetar(icao) {
    const parts = await this.client.send(COMMANDS.REQUEST_METAR, [icao]);
    const body = parts[1] === icao ? parts.slice(2) : parts.slice(1);
    return body.join(';').trim();
  }

  // Baylist entries are this tool's window into Aurora's native sector-
  // coordination system (Advanced Aurora Functions describes the underlying
  // offer/accept/reject flow as PM-driven). #BAY just reads the current
  // list; it doesn't distinguish "addressed to me" from "everyone's
  // requests" - server.js filters by sender/receiver callsign itself.
  //
  // Real Aurora answers an EMPTY bay with "@BAY;No data in bay" (confirmed by
  // a raw probe of the live server) - an "@" line, not the doc's
  // "#BAY;Baylist". AuroraClient never matched that to the pending request,
  // so every poll sat in the single-in-flight queue until the 8s timeout,
  // stalling every other command behind it (the baylist polls every 10s: the
  // queue was blocked most of the time). Both forms are accepted now; the "@"
  // one just means "nothing in the bay".
  async fetchBaylist() {
    const parts = await this.client.send(COMMANDS.REQUEST_BAYLIST, [], {
      acceptCodes: [COMMANDS.REQUEST_BAYLIST, '@BAY'],
    });
    if (parts[0] !== '@BAY') return parseBaylist(parts.slice(1));
    if (!/no data/i.test(parts[1] || '')) console.warn(`[baylist] unerwartete @BAY-Antwort: ${parts.slice(1).join(';')}`);
    return [];
  }

  // Text-only pilots (/T) and inter-facility coordination fallback both go
  // to the primary frequency rather than a specific callsign's private tab.
  async sendPrimaryFrequencyMessage(callsign, text) {
    await this.client.send(COMMANDS.SEND_PRIMARY_FREQUENCY, [callsign, text]);
  }
}

module.exports = AuroraSyncService;
module.exports.canonStation = canonStation;

// `node src/aurora/AuroraSyncService.js` - offline check of which strips a
// position sweep polls and which flight plan is re-read, no Aurora involved.
if (require.main === module) {
  (async () => {
    const assert = require('node:assert/strict');
    const StripStore = require('../strips/StripStore');
    const store = new StripStore();
    const sync = new AuroraSyncService({}, store, {}, { trafficIntervalMs: 1, positionIntervalMs: 1 });
    sync.ownCallsign = 'EDDF_APP';
    const add = (callsign, extra) => store.upsertFlightPlan(callsign, { departure: 'EDDM', arrival: 'EDDF', onGround: '0', speed: '250', ...extra });

    // --- position sweep: mine + moving EDDF traffic first, only IDLE_PER_SWEEP of the rest ---
    add('MINE', { onGround: '1', speed: '0', assumedStation: 'EDDF_APP' }); // parked but mine
    add('FLYING'); // EDDF arrival, airborne
    add('TAXIING', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '15' });
    add('PARKED', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0' }); // not moving, not mine -> idle
    add('ARCHIVED', { archived: true }); // handed over -> idle
    add('FORCED', { departure: 'EDLL', arrival: 'EGLL', boardOverride: 'inbound' }); // put on the board by hand
    for (let i = 0; i < 8; i += 1) add(`FAR${i}`, { departure: 'LEMD', arrival: 'LFPG' }); // overflights
    const plan = sync._positionPlan();
    assert.deepEqual(plan.slice(0, 4), ['MINE', 'FLYING', 'TAXIING', 'FORCED'], 'hot strips first, every sweep');
    assert.equal(plan.length, 4 + IDLE_PER_SWEEP, 'idle strips are capped per sweep');
    assert.ok(!plan.includes('FAR0') || !plan.includes('FAR7'), 'not every overflight in one sweep');
    // least recently polled idle strips go first, so every strip gets its turn
    store.all().filter((s) => /^FAR/.test(s.callsign)).forEach((s, i) => sync._polledAt.set(s.callsign, 1000 + i));
    sync._polledAt.set('PARKED', 1);
    sync._polledAt.set('ARCHIVED', 2);
    assert.deepEqual(sync._positionPlan().slice(4), ['PARKED', 'ARCHIVED', 'FAR0', 'FAR1', 'FAR2']);
    sync.ownCallsign = null;
    assert.ok(!sync._positionPlan().slice(0, 3).includes('MINE'), 'unknown own callsign: nothing is "mine"');
    sync.ownCallsign = 'EDDF_APP';

    // handed to this station by somebody else: polled every sweep, even parked or archived
    store.upsertFlightPlan('OFFER', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0', assumedStation: 'EDDF_TWR', nextStation: 'EDDF_APP' });
    store.upsertFlightPlan('OFFERHIDDEN', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0', archived: true, assumedStation: 'EDDF_TWR', nextStation: 'EDDF_APP' });
    store.upsertFlightPlan('NOTME', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0', assumedStation: 'EDDF_TWR', nextStation: 'EDDF_DEP' });
    sync._polledAt.set('OFFER', Date.now());
    sync._polledAt.set('OFFERHIDDEN', Date.now());
    sync._polledAt.set('NOTME', Date.now());
    const withOffers = sync._positionPlan();
    assert.ok(withOffers.includes('OFFER') && withOffers.includes('OFFERHIDDEN'), 'offered to me: hot, whatever else');
    assert.ok(!withOffers.includes('NOTME'), 'offered to somebody else: normal rotation (polled just now)');
    for (const c of ['OFFER', 'OFFERHIDDEN', 'NOTME']) store.remove(c);

    // many idle strips: the idle share grows (each one about every IDLE_ROTATION_SWEEPS sweeps), up to a cap
    const crowd = new StripStore();
    const crowdSync = new AuroraSyncService({}, crowd, {}, { trafficIntervalMs: 1, positionIntervalMs: 1 });
    crowdSync.ownCallsign = 'EDDF_APP';
    for (let i = 0; i < 60; i += 1) crowd.upsertFlightPlan(`P${i}`, { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0' });
    assert.equal(crowdSync._positionPlan().length, 10, '60 idle strips: 10 per sweep (every strip within 6 sweeps)');
    for (let i = 60; i < 300; i += 1) crowd.upsertFlightPlan(`P${i}`, { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0' });
    assert.equal(crowdSync._positionPlan().length, IDLE_MAX_PER_SWEEP, '300 idle strips: capped');

    // station names: one spelling
    assert.equal(canonStation(' eddf_a_gnd '), 'EDDF_A_GND');
    assert.equal(canonStation(undefined), '');

    // a strip this station let go of recently is polled first of the idle ones (to see a hand-back) - for a while only
    store.upsertFlightPlan('LETGO', { departure: 'EDDF', arrival: 'EDDL', onGround: '0', speed: '250', archived: true, hiddenAt: Date.now() - 1000 });
    store.upsertFlightPlan('LONGAGO', { departure: 'EDDF', arrival: 'EDDL', onGround: '1', speed: '0', archived: true, hiddenAt: Date.now() - HANDBACK_WATCH_MS - 1000 });
    sync._polledAt.set('LETGO', Date.now()); // both polled just now - by rotation alone they would come last
    sync._polledAt.set('LONGAGO', Date.now());
    assert.equal(sync._positionPlan()[4], 'LETGO', 'recently let go: first among the idle strips');
    assert.ok(!sync._positionPlan().includes('LONGAGO'), 'let go long ago: back in the normal rotation (polled just now -> not in this sweep)');

    // --- flight plan re-read: incomplete plans every PLAN_RETRY_MS, complete ones every PLAN_REFRESH_MS ---
    const planStore = new StripStore();
    const planSync = new AuroraSyncService({}, planStore, {}, { trafficIntervalMs: 1, positionIntervalMs: 1 });
    const fetched = [];
    planSync.fetchFlightPlan = async (callsign) => {
      fetched.push(callsign);
      planSync._planFetchedAt.set(callsign, Date.now());
    };
    planStore.upsertPosition('NOPLAN', { speed: '250' }); // plan never arrived
    planStore.upsertFlightPlan('HALF', { departure: 'EDDM', arrival: '' });
    planStore.upsertFlightPlan('FULL', { departure: 'EDDM', arrival: 'EDDF' });
    const ago = (ms) => Date.now() - ms;
    planSync._planFetchedAt.set('NOPLAN', ago(PLAN_RETRY_MS + 1000));
    planSync._planFetchedAt.set('HALF', ago(PLAN_RETRY_MS + 500));
    planSync._planFetchedAt.set('FULL', ago(PLAN_RETRY_MS + 1000)); // complete: not due yet
    await planSync._refreshOneFlightPlan();
    await planSync._refreshOneFlightPlan();
    await planSync._refreshOneFlightPlan();
    assert.deepEqual(fetched, ['NOPLAN', 'HALF'], 'incomplete plans are re-read, one per call, a complete one is left alone');
    planSync._planFetchedAt.set('FULL', ago(PLAN_REFRESH_MS + 1000));
    await planSync._refreshOneFlightPlan();
    assert.deepEqual(fetched, ['NOPLAN', 'HALF', 'FULL'], 'a complete plan is re-read after PLAN_REFRESH_MS');

    // --- an empty #FP answer never blanks a plan that is already known ---
    const answers = [
      ['#FP', 'XYZ1', 'EDDM', 'EDDF', '', '1200', 'A320', 'M', 'I', 'S', 'S', '350', '450', '', '', 'DCT', ''], // full plan
      ['#FP', 'XYZ1', ...Array(15).fill('')], // empty record
      ['#FP', 'XYZ1', 'EDDM', 'EDDL', '', '1200', 'A320', 'M', 'I', 'S', 'S', '350', '450', '', '', 'DCT', ''], // plan amended
    ];
    const fpStore = new StripStore();
    const fpSync = new AuroraSyncService({ send: async (cmd) => (cmd === '#FP' ? answers.shift() : Promise.reject(new Error('no path'))) }, fpStore, { ingestRoute() {}, ingestPath() {} }, { trafficIntervalMs: 1, positionIntervalMs: 1 });
    fpSync.on('syncError', () => {});
    await fpSync.fetchFlightPlan('XYZ1');
    assert.equal(fpStore.get('XYZ1').arrival, 'EDDF');
    await fpSync.fetchFlightPlan('XYZ1');
    assert.equal(fpStore.get('XYZ1').arrival, 'EDDF', 'empty answer ignored');
    await fpSync.fetchFlightPlan('XYZ1');
    assert.equal(fpStore.get('XYZ1').arrival, 'EDDL', 'a real amendment still goes through');
    fpSync.client.send = async () => ['#FP', 'NEW1', ...Array(15).fill('')];
    await fpSync.fetchFlightPlan('NEW1');
    assert.equal(fpStore.get('NEW1').arrival, '', 'a first empty answer is stored (incomplete -> re-read later)');
    // --- gate label: #LBGTE goes out as CALLSIGN;GATE, Aurora's echo lands in assignedGate, an unknown callsign makes no strip ---
    const sent = [];
    const gateStore = new StripStore();
    const gateSync = new AuroraSyncService({ send: async (cmd, args) => (sent.push([cmd, ...args]), [cmd, args[0], args[1].toUpperCase()]) }, gateStore, {}, { trafficIntervalMs: 1, positionIntervalMs: 1 });
    const updates = [];
    gateSync.on('stripUpdated', (s) => updates.push(s.assignedGate));
    gateStore.upsertFlightPlan('GATE1', { departure: 'EDDF', arrival: 'EDDM' });
    await gateSync.setGate('GATE1', 'a12');
    assert.deepEqual(sent[0], ['#LBGTE', 'GATE1', 'a12']);
    assert.equal(gateStore.get('GATE1').assignedGate, 'A12', "Aurora's echo is what the strip carries");
    assert.deepEqual(updates, ['A12']);
    await gateSync.setGate('GHOST', 'B1');
    assert.equal(gateStore.get('GHOST'), undefined, 'a callsign Aurora knows but this tool does not gets no ghost strip');
    console.log('AuroraSyncService.js: position plan + flight plan refresh + gate label checks ok');
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
