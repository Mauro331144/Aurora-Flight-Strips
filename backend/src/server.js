const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const config = require('./config');
const AuroraClient = require('./aurora/AuroraClient');
const AuroraSyncService = require('./aurora/AuroraSyncService');
const WaypointIndex = require('./aurora/WaypointIndex');
const StripStore = require('./strips/StripStore');
const { createHandoffWatch } = require('./strips/handoffWatch');
const { createGateSync } = require('./strips/gateSync');
const { createLandedWatch } = require('./strips/landedWatch');
const { createSyncClient } = require('./sync');
const { createProfileStore } = require('./profiles');
const { createAirportLookup } = require('./airports');
const { createAirportStore, sanitize: checkAirport } = require('./airportProfile');
const { createAutofill } = require('./airportAutofill');
const { createLibraryClient } = require('./libraryClient');
const { nearestStand: nearestOwnStand, drawStand, fetchStands } = require('./stands');
const WhazzupClient = require('./ivao/WhazzupClient');
const { readTelephonyFile, drawGate, snapToStand, apronAreaForGate, airlineNames } = require('./gates');
const { isSchengenAirport } = require('./schengen');
const { isLvpMetar } = require('./aurora/metarLvp');
const { liveDeviation } = require('./aurora/liveCheck');

function createServer() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Standalone .exe release (see README "Standalone .exe Release"): the
  // build stages a copy of the Vite production build into backend/public/
  // (scripts/stage-release-assets.js), so the packaged app serves the whole
  // iPad UI itself on the one port the end user is given - no separate
  // frontend dev server, no second port to explain. existsSync makes this
  // self-configuring: absent in every normal dev checkout (frontend runs via
  // its own Vite dev server on 5173 instead, unchanged), present only in a
  // staged/packaged build. The catch-all route MUST be registered after the
  // /api/* routes below (Express matches in registration order) so it never
  // shadows them.
  const publicDir = path.join(__dirname, '..', 'public');
  const servesOwnFrontend = fs.existsSync(publicDir);
  if (servesOwnFrontend) {
    app.use(express.static(publicDir));
  }

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, { cors: { origin: '*' } });

  const store = new StripStore();
  const waypointIndex = new WaypointIndex();

  // The airport this connector works for (airportProfile.js): everything that used to say "EDDF" asks this.
  // It is read per use, so a changed airport counts at once; the clients reload (airport:changed below).
  const airportStore = createAirportStore({ file: config.airportFile, dir: config.airportsDir, icao: config.airportIcao });
  const airport = () => airportStore.get();

  // Runway configuration ("Betriebsrichtung") is genuinely shared, airport-wide
  // state - unlike ATC Position (which each iPad picks independently and is
  // kept client-local), every controller must see the same direction. Held
  // here in memory and broadcast on change; Aurora has no concept of this
  // itself, so it only ever flows between this backend and its clients.
  let runwayConfig = airport().runways.defaultConfig;
  const client = new AuroraClient({ host: config.auroraHost, port: config.auroraPort });
  const sync = new AuroraSyncService(client, store, waypointIndex, {
    trafficIntervalMs: config.trafficIntervalMs,
    positionIntervalMs: config.positionIntervalMs,
    airportIcao: () => airport().icao,
  });
  const whazzup = new WhazzupClient();
  const whazzupAirport = (p) => ({ icao: p.icao, prefixes: p.stationPrefixes, configIds: p.runways.configs.map((c) => c.id) });
  whazzup.setAirport(whazzupAirport(airport()));

  // Everything airport specific about gates, SIDs and frequencies comes from the airport profile (airportProfile.js:
  // stands, gates, frequencies, procedures.sidTable) - Frankfurt's too (airports/EDDF.json). The radiotelephony
  // callsigns of the airlines ("TUI" -> "TUI JET") are the same everywhere (FAA_ICAO_Telephony.json).
  let telephony = {};
  try {
    telephony = readTelephonyFile(path.join(config.eddfChartsDir, config.telephonyFile));
  } catch (err) {
    console.warn(`[gates] ${config.telephonyFile} not read - airlines are named by the airport profile only (npm run fetch:telephony): ${err.message}`);
  }
  const sidTable = () => airport().procedures.sidTable ?? {};
  const airlinesOfAirport = () => airlineNames(airport().gates, telephony);
  const apronAreaOf = (gate) => apronAreaForGate(airport().gates, gate);

  // Manual drag order per list, shared across every connected iPad (mirrors a
  // physical strip bay everyone looks at). Until a list has been manually
  // reordered, the frontend computes display order itself (EOBT for outbound,
  // callsign for inbound) and this stays empty for it.
  const order = { inbound: [], outbound: [] };

  // Standby Queue: a shared, manually-curated list of {callsign, reason,
  // addedAt}. Not a real duplicate strip record - StripStore is keyed by
  // callsign, so a literal second copy isn't representable - just a tagged
  // reference the frontend looks back up against the live strip (see
  // StandbyQueuePanel.jsx).
  const standbyQueue = [];

  // Top-down: which specific ATC_POSITION_GROUPS positions (e.g. "Süd
  // Approach", not just "approach") are marked as separately staffed right
  // now, besides whoever's looking. Genuinely shared/global (like
  // runwayConfig) - every controller's UI rights depend on the SAME answer
  // to "is anyone else covering this level", so this can't be a per-device
  // guess. See frontend's topDown.js for the inheritance math itself.
  let onlineStations = [];

  let auroraConnected = false;
  let lastAtisSuggestion = null;
  let lastAtis = null; // { letter, station, timestamp } of EDDF's ATIS, see WhazzupClient.getAtis
  let lvpActive = false;
  let lastMetar = null;
  let lastBaylistKey = '';
  let lastBaylist = [];
  // For the settings menu's diagnostics tab (buildDiag below): when each
  // background source last answered for real, and the last Aurora-vs-tracker
  // comparison of the live altitude/speed (aurora/liveCheck.js).
  let lastMetarAt = 0;
  let lastBaylistAt = 0;
  let lastNeighborAt = 0;
  let lastLiveDeviation = null;

  // Background cache for the Transfer popover / Baylist COORD form's
  // "online stations" dropdown - see neighborAtcIntervalMs in config.js.
  // Two live sources merged so either being unavailable doesn't blank out
  // the other: Aurora's own #ATC/#ATCT (refreshed on its own poll loop
  // below - wins on overlap, since it carries the inTransferList flag
  // Aurora itself considers relevant) and the IVAO Whazzup tracker (the
  // whole network, refreshed on WhazzupClient's own cadence). Deliberately
  // online-only - this used to also fall back to charted-but-not-confirmed-
  // online frequencies from the Quickview PDF, which meant a station nobody
  // was actually sitting at could show up as a transfer target; see
  // EddfChartData.getFrequency() for where that chart data still
  // legitimately belongs (a live frequency lookup, not a "who's online"
  // list). Recomputed whenever EITHER source ticks, and only re-broadcast
  // when the merged result actually changed - same "only push on real
  // change" shape as baylist below.
  let lastAuroraNeighborAtc = [];
  let neighborAtc = [];
  let lastNeighborAtcKey = '';

  function recomputeNeighborAtc() {
    const known = new Set(lastAuroraNeighborAtc.map((s) => s.station));
    const ivaoOnly = whazzup
      .getAtcList()
      .filter((s) => !known.has(s.station))
      .map((s) => ({ ...s, inTransferList: false }));
    // Online/offline stays live-only (see this function's header comment on
    // why), but the FREQUENCY shown for an already-confirmed-online station
    // now prefers the chart's own published value over Aurora's live field -
    // exactly the "legitimate" chart-frequency use that comment points at.
    const merged = [...lastAuroraNeighborAtc, ...ivaoOnly].map((s) => ({
      ...s,
      freq: airport().frequencies?.[s.station] || s.freq,
    }));
    const key = JSON.stringify(merged);
    if (key === lastNeighborAtcKey) return;
    lastNeighborAtcKey = key;
    neighborAtc = merged;
    io.emit('neighborAtc:update', neighborAtc);
  }

  // Own connected station callsign - see AuroraSyncService.getOwnCallsign's
  // own comment for the #CONN/#CTRL response-code ambiguity this works
  // around. Re-fetched on every (re)connect, not just once at startup, so
  // it stays correct if the controller logs into Aurora under a different
  // position mid-session. Used both for auto ATC-position detection
  // (App.jsx) and for telling "assumed by me" apart from "assumed by
  // someone else" (FlightStrip.jsx) - see recomputeNeighborAtc above for
  // the same "only broadcast on change" shape.
  let ownCallsign = null;
  client.on('connected', () => {
    auroraConnected = true;
    console.log(`[aurora] connected to ${config.auroraHost}:${config.auroraPort}`);
    io.emit('connection:status', { connected: true });
    // First METAR a few seconds after (re)connecting instead of up to a full
    // interval later (the header's wind/QNH would sit empty until then);
    // retried while the queue is busy with the initial sync.
    const firstMetar = (tries) =>
      pollMetar().then((ran) => {
        if (!ran && tries > 0) setTimeout(() => firstMetar(tries - 1), 3000);
      });
    setTimeout(() => firstMetar(5), 3000);
    refreshOwnCallsign();
  });
  // #CONN is asked until it answers (the first try runs into the initial sync's queue and may time out - the
  // old single try left "who is me" unknown until the next reconnect, and with it every "assumed by me" and
  // every hand-back to this station), then every minute (the controller may log in under another position).
  let ownCallsignTimer = null;
  function refreshOwnCallsign() {
    clearTimeout(ownCallsignTimer);
    sync
      .getOwnCallsign()
      .then((callsign) => {
        ownCallsignTimer = setTimeout(refreshOwnCallsign, callsign ? 60000 : 5000);
        if (callsign === ownCallsign) return;
        ownCallsign = callsign;
        sync.ownCallsign = callsign;
        console.log(`[aurora] own callsign: ${ownCallsign || '(unknown - #CONN returned nothing)'}`);
        io.emit('ownCallsign:update', ownCallsign);
        // Strips already in the store were synced before we knew who "mine" is.
        for (const s of store.all()) {
          const stamped = syncAssumedStamp(s);
          if (stamped !== s) io.emit('strips:update', stamped);
        }
      })
      .catch((err) => {
        if (auroraConnected) {
          console.warn('[aurora] #CONN (own callsign) failed:', err.message);
          ownCallsignTimer = setTimeout(refreshOwnCallsign, 5000);
        }
      });
  }
  client.on('disconnected', () => {
    auroraConnected = false;
    console.log('[aurora] disconnected, will retry...');
    io.emit('connection:status', { connected: false });
  });
  client.on('error', (err) => console.warn('[aurora] socket error:', err.message));
  client.on('protocolError', (line) => console.warn('[aurora] protocol error:', line));
  sync.on('syncError', (err) => console.warn('[aurora] sync error:', err.message));

  // assumedAt is the board's order key for the "assumed by me" group (see
  // frontend utils/boardOrder.js): stamped here for any strip that turns up as
  // mine without one - assumed through the ASSUME button, in Aurora itself, or
  // before a restart - so its place is its assumption order and a newly
  // assumed strip lands below the ones already assumed. Cleared once it isn't
  // mine any more, so a later re-assume lands at the bottom again. Strictly
  // increasing, so two stamps never tie (manual moves re-deal these keys).
  let lastAssumedStamp = 0;
  function syncAssumedStamp(strip) {
    if (!ownCallsign) return strip;
    const mine = strip.assumedStation === ownCallsign;
    if (mine && !strip.assumedAt) {
      lastAssumedStamp = Math.max(Date.now(), lastAssumedStamp + 1);
      return store.patchLocal(strip.callsign, { assumedAt: lastAssumedStamp });
    }
    if (!mine && strip.assumedAt) return store.patchLocal(strip.callsign, { assumedAt: null });
    return strip;
  }

  // Auto-unarchive: a strip taken off the board (released, handed off, or removed
  // with the X) only reappeared via a manual Global-List restore. Every strip
  // update routes through here - the one choke point for "Aurora says this is
  // mine again" - so a strip handed (back) to this station comes back by itself:
  // assumed by me, or offered to me by another controller. Only on the CHANGE
  // (utils/handoffWatch.js): while a release/hand-off is under way Aurora still
  // says "assumed by me", and acting on that repeat un-hid the strip right after
  // it vanished.
  const handoffWatch = createHandoffWatch();
  // Gates are shared through Aurora's "assigned gate" (strips/gateSync.js): the
  // same choke point takes over a gate somebody else labelled, or drops one
  // that was cleared in Aurora.
  const gateSync = createGateSync();
  // An inbound that has landed and rolls out below 50 kt loses its speed/altitude/
  // waypoint labels by itself (strips/landedWatch.js) - the same choke point.
  const landedWatch = createLandedWatch(() => airport());
  // Ground status other controllers' connectors set (sync.js): applied at once to a strip we know, kept
  // for one we only see in a moment (their Aurora knows the flight earlier than ours).
  const pendingRemote = new Map();
  // One client per airport room: a new airport joins its own room and the old client leaves.
  let groundSync = null;
  function startGroundSync() {
    groundSync?.stop();
    groundSync = null;
    pendingRemote.clear();
    if (!config.syncUrl || !config.syncKey) return;
    groundSync = createSyncClient({
      url: config.syncUrl,
      key: config.syncKey,
      airport: config.syncAirport || airport().icao,
      log: (line) => console.log('[sync]', line),
      onRemote: (callsign, fields) => {
        if (store.get(callsign)) return broadcast(store.patchLocal(callsign, fields));
        pendingRemote.delete(callsign);
        pendingRemote.set(callsign, { ...pendingRemote.get(callsign), ...fields });
        if (pendingRemote.size > 500) pendingRemote.delete(pendingRemote.keys().next().value);
        return undefined;
      },
    });
    groundSync.start();
  }
  startGroundSync();
  sync.on('stripUpdated', (strip) => {
    if (pendingRemote.has(strip.callsign)) {
      strip = store.patchLocal(strip.callsign, pendingRemote.get(strip.callsign));
      pendingRemote.delete(strip.callsign);
    }
    const handedToMe = handoffWatch.handedToMe(strip, ownCallsign);
    if (strip.archived && handedToMe) {
      strip = store.patchLocal(strip.callsign, { archived: false });
    }
    const gateMove = gateSync.decide(strip);
    if (gateMove) {
      strip = store.patchLocal(
        strip.callsign,
        gateMove.clear
          ? { gate: '', gateSource: null, apronArea: null }
          : { gate: gateMove.gate, gateSource: 'aurora', apronArea: apronAreaOf(gateMove.gate) }
      );
    }
    if (landedWatch.decide(strip, ownCallsign)) clearLandedLabels(strip.callsign);
    io.emit('strips:update', syncAssumedStamp(strip));
  });
  sync.on('stripRemoved', (callsign) => {
    handoffWatch.forget(callsign);
    gateSync.forget(callsign);
    landedWatch.forget(callsign);
    io.emit('strips:remove', callsign);
  });

  const broadcast = (strip) => {
    if (strip) io.emit('strips:update', strip);
  };

  // A gate labelled in this tool also goes to Aurora (#LBGTE) so the OTHER users
  // of the tool get it (strips/gateSync.js): each connector sits next to its own
  // Aurora, only the network behind it is shared. The local value is set already
  // (instant UI); when Aurora refuses, it stays local and the controller is told.
  async function pushGate(callsign, gate, socket) {
    gateSync.push(callsign, gate);
    try {
      await sync.setGate(callsign, gate);
      gateSync.pushed(callsign, gate, true);
    } catch (err) {
      gateSync.pushed(callsign, gate, false);
      console.warn(`[gate] ${callsign} ${gate}: ${err.message}`);
      socket.emit('action:error', { action: 'setGate', callsign, message: `Gate set locally only - Aurora: ${err.message}` });
    }
  }

  // Blanks altitude/speed/waypoint in Aurora - each its own #LB* command, one
  // failure doesn't stop the others. onlySet: just the labels that are set (a
  // release has nothing to clear on an empty one, and an empty command is one
  // more thing Aurora can refuse). Resolves with the first failure, if any.
  async function clearLabels(callsign, { onlySet = false } = {}) {
    const strip = store.get(callsign) || {};
    const jobs = [
      ['altitudeLabel', () => sync.setAltitude(callsign, '')],
      ['speedLabel', () => sync.setSpeed(callsign, '')],
      ['waypointLabel', () => sync.setWaypoint(callsign, '')],
    ].filter(([field]) => !onlySet || String(strip[field] ?? '') !== '');
    const results = await Promise.allSettled(jobs.map(([, run]) => run()));
    return results.find((r) => r.status === 'rejected')?.reason;
  }

  // The automatic clear for a landed inbound: only the labels that are set, and the
  // CLRD APP highlight goes with them (as with CLR LBL). A refusal is said once -
  // CLR LBL on the strip stays as the manual way.
  async function clearLandedLabels(callsign) {
    broadcast(store.patchLocal(callsign, { approachCleared: false }));
    const failed = await clearLabels(callsign, { onlySet: true });
    if (failed) {
      console.warn(`[landed] ${callsign}: ${failed.message}`);
      io.emit('action:error', { action: 'clearLabel', callsign, message: `Labels not cleared automatically: ${failed.message}` });
    } else {
      console.log(`[landed] ${callsign}: Labels gelöscht (am Boden, unter 50 kt)`);
    }
  }

  // Takes the strip off the board at once (archived - the Global List still
  // has it), then runs `work`, the Aurora commands. When that fails and the
  // aircraft is still mine afterwards, nothing happened: the strip goes back on
  // the board. (The re-read first: a command that timed out may still have gone
  // through - a strip that really was released stays hidden.) Resolves with the
  // error, or null.
  async function hideWhile(callsign, patch, work) {
    const wasArchived = Boolean(store.get(callsign)?.archived);
    // hiddenAt: the sweep looks at a strip this station let go of first for a
    // while (AuroraSyncService HANDBACK_WATCH_MS) - to see it handed back
    broadcast(store.patchLocal(callsign, { ...patch, archived: true, hiddenAt: Date.now() }));
    try {
      await work();
      return null;
    } catch (err) {
      await sync.refreshPosition(callsign).catch(() => {});
      const gone = ownCallsign && store.get(callsign)?.assumedStation !== ownCallsign;
      if (!gone) broadcast(store.patchLocal(callsign, { archived: wasArchived, hiddenAt: null }));
      return err;
    }
  }

  setInterval(() => {
    io.emit('waypoints:update', waypointIndex.list());
  }, config.waypointBroadcastMs);

  // Fires on every real Whazzup poll (see WhazzupClient's 'update' event) -
  // ATIS-suggestion checking used to run on its own separate 5s timer, which
  // could both miss a change for up to 5s and re-check the same stale
  // snapshot between real fetches (Whazzup itself only actually refreshes
  // every pollIntervalMs, 30s by default); tying it to the real event fixes
  // both. Also broadcasts the live pilot snapshot (GS + position - see
  // FlightStrip.jsx's GS display and App.jsx's QDM tool, both of which
  // prefer this Tracker-API data over Aurora's own #TRPOS per the brief) and
  // runs outbound gate auto-detection off the same tick.
  whazzup.on('update', () => {
    const suggestion = whazzup.getAtisRunwaySuggestion();
    if (suggestion !== lastAtisSuggestion) {
      lastAtisSuggestion = suggestion;
      io.emit('atis:runwaySuggestion', suggestion);
    }

    // Only on a real change (the letter changes every half hour or so).
    const atis = whazzup.getAtis();
    if (JSON.stringify(atis) !== JSON.stringify(lastAtis)) {
      lastAtis = atis;
      io.emit('atis:info', atis);
    }

    const pilots = whazzup.getPilotsSnapshot();
    io.emit('whazzup:pilots', pilots);
    // Unit sanity net for the Aurora-sourced live altitude/speed - see aurora/liveCheck.js.
    const dev = liveDeviation(store.all(), pilots);
    lastLiveDeviation = dev;
    if (dev) console.log(`[live] Aurora vs. Tracker (n=${dev.n}): Höhe Ø-Abweichung ${dev.altitudeFt} ft, GS ${dev.groundSpeedKt} kt`);

    // Whazzup's ATC snapshot just changed too - recheck the merged
    // Transfer/COORD dropdown cache (see recomputeNeighborAtc above).
    recomputeNeighborAtc();

    // Gate auto-detection, both directions: cross-reference each strip of this
    // airport's live Whazzup position against the real stand coordinates from
    // EDDF-Gates.pdf, and only accept a match within nearestStand's tight
    // ~90m radius - so this never assigns a generic terminal/pier letter,
    // only an exact real stand ID or nothing. Runs for inbounds too (not
    // just outbounds): the initial inbound gate is necessarily a rough draw
    // (drawn before the aircraft has reached any stand at all, see
    // GateListParser's airline/Schengen-based random pick), so once it's
    // actually landed and parked, this corrects it to the precise stand -
    // same mechanism outbounds already had. Only overwrites a gate this
    // mechanism itself set before (gateSource 'auto') or that's still empty
    // - a controller's own manual override (or a gate taken over from Aurora,
    // 'aurora') always wins and is never silently replaced.
    const home = airport().icao;
    // the stands of the airport profile (none: no detection)
    const ownStands = airport().stands ?? [];
    const standAt = ownStands.length ? (lat, lon) => nearestOwnStand(ownStands, lat, lon) : null;
    for (const strip of standAt ? store.all() : []) {
      if (strip.departure !== home && strip.arrival !== home) continue;
      if (strip.gateSource === 'manual' || strip.gateSource === 'aurora') continue;
      const pilot = pilots[strip.callsign];
      if (!pilot || !pilot.onGround || pilot.latitude == null || pilot.longitude == null) continue;
      const stand = standAt(pilot.latitude, pilot.longitude);
      if (!stand || stand.id === strip.gate) continue;
      const updated = store.patchLocal(strip.callsign, {
        gate: stand.id,
        gateSource: 'auto',
        apronArea: apronAreaOf(stand.id),
      });
      if (updated) io.emit('strips:update', updated);
    }
  });

  // Re-entrancy guards for the three polling loops below - same shape and
  // same reason as AuroraSyncService's _syncTraffic/_syncPositions (see that
  // file's comments): these are separate setIntervals that were NOT covered
  // by that earlier fix, and baylistIntervalMs (10s default) is short enough
  // that a slow round-trip (real Aurora/IVAO latency, or this same request
  // queued behind a busy position-sync sweep on the shared AuroraClient
  // queue) lets the next tick fire before the previous #BAY fetch even
  // finished - stacking a fresh, never-caught-up request on top every 10
  // seconds, each one sitting in queue longer than the last, several
  // eventually exceeding their own 8000ms timeout. This is what was actually
  // behind the third live-test round's reported "[baylist] fetch failed:
  // Aurora request timed out: #BAY" - not a TCP-framing or queue-strictness
  // bug (both re-verified correct again this round), a second instance of
  // the exact overlapping-sweep class of bug the second live-test round's
  // fix addressed only inside AuroraSyncService, not here.
  let metarPolling = false;
  let baylistPolling = false;
  let neighborAtcPolling = false;

  // The airport's own METAR via Aurora (#METAR): checked for the exact LVP triggers
  // given (RVR<600m / VV/// / CAT II/III) - see aurora/metarLvp.js - and shown
  // as wind/QNH in the header. Broadcast whenever the text OR the LVP state
  // changes (it used to be the state only, so the text went stale in every
  // client). Returns false when this tick was skipped.
  async function pollMetar() {
    // Fourth live-test round: skip outright (not just guard against self-
    // overlap) when the shared AuroraClient queue is already busy with
    // something else - see AuroraSyncService._syncTraffic's comment on the
    // same check for why.
    if (!auroraConnected || metarPolling || sync.client.isBusy()) return false;
    metarPolling = true;
    try {
      const metar = await sync.requestMetar(config.metarIcao || airport().metarIcao);
      // An empty reply means Aurora has no METAR to give right now (seen
      // right after Aurora restarts, along with @ERR "Incomplete data"
      // answers to everything else) - keep the last real METAR and the LVP
      // state derived from it instead of blanking the header and switching
      // LVP off; the caller retries.
      if (!metar) {
        console.warn('[metar] leere Antwort von Aurora - letztes METAR bleibt bestehen');
        return false;
      }
      lastMetarAt = Date.now();
      const active = isLvpMetar(metar);
      if (active !== lvpActive || metar !== lastMetar) {
        lvpActive = active;
        lastMetar = metar;
        console.log(`[metar] ${metar}`);
        io.emit('lvp:status', { active, metar });
      }
    } catch (err) {
      console.warn('[lvp] METAR fetch failed:', err.message);
    } finally {
      metarPolling = false;
    }
    return true;
  }
  setInterval(pollMetar, config.metarIntervalMs);

  // Baylist: Aurora's native sector-coordination mechanism (#BAY). Polled
  // and broadcast whole - the frontend filters by sender/receiver per strip/
  // role. Only re-broadcasts when the list actually changed.
  setInterval(async () => {
    // See the METAR loop's comment above - same fourth-round check.
    if (!auroraConnected || baylistPolling || sync.client.isBusy()) return;
    baylistPolling = true;
    try {
      const list = await sync.fetchBaylist();
      lastBaylistAt = Date.now();
      const key = JSON.stringify(list);
      if (key !== lastBaylistKey) {
        lastBaylistKey = key;
        lastBaylist = list;
        io.emit('baylist:update', list);
      }
    } catch (err) {
      console.warn('[baylist] fetch failed:', err.message);
    } finally {
      baylistPolling = false;
    }
  }, config.baylistIntervalMs);

  // Aurora side of the Transfer/COORD dropdown cache (see
  // recomputeNeighborAtc above) - #ATC/#ATCT polled here in the background,
  // never on-demand from a dropdown open.
  setInterval(async () => {
    // See the METAR loop's comment above - same fourth-round check.
    if (!auroraConnected || neighborAtcPolling || sync.client.isBusy()) return;
    neighborAtcPolling = true;
    try {
      lastAuroraNeighborAtc = await sync.fetchNeighborAtc();
      lastNeighborAt = Date.now();
      recomputeNeighborAtc();
    } catch (err) {
      console.warn('[neighborAtc] fetch failed:', err.message);
    } finally {
      neighborAtcPolling = false;
    }
  }, config.neighborAtcIntervalMs);

  // Diagnostics tab of the settings menu: timestamps of the last real answer
  // of every source plus what the position sweep costs, pushed every few
  // seconds. Timestamps are server time (`now` travels along, so the client
  // can show ages without trusting its own clock). Answers "why is X slow?"
  // without anyone reading the console.
  function buildDiag() {
    const all = store.all();
    return {
      now: Date.now(),
      aurora: {
        connected: auroraConnected,
        queue: client.queue.length,
        ownCallsign,
        ...sync.stats,
      },
      strips: { total: all.length, archived: all.filter((s) => s.archived).length },
      sync: groundSync ? groundSync.status() : null,
      tracker: { lastOkAt: whazzup.lastOkAt, error: whazzup.lastError },
      metarAt: lastMetarAt,
      baylistAt: lastBaylistAt,
      neighborAt: lastNeighborAt,
      live: lastLiveDeviation,
      uptimeS: Math.round(process.uptime()),
    };
  }
  setInterval(() => io.emit('diag:update', buildDiag()), config.diagIntervalMs);

  // What each connected device says about the top of its screen (frontend
  // utils/displayReport.js: status-bar/safe-area numbers, where the header
  // really sits) - kept per device (IP + browser), newest last, readable from
  // the PC with GET /api/displays. Made for "the title bar sits under the iPad's
  // status bar": the numbers come off the iPad instead of being guessed.
  const displayReports = new Map();
  // The iPads' settings profiles, kept on this PC (profiles.js).
  const profiles = createProfileStore(config.profilesFile);
  // Destination decoder fallback for airports the frontend's German table lacks (airports.js).
  const lookupAirport = createAirportLookup(path.join(config.eddfChartsDir, config.airportsFile));
  // First profile for an ICAO code from the airport list (airportAutofill.js) - read when first asked.
  const autofill = createAutofill(path.join(config.eddfChartsDir, config.runwaysFile));
  // The airports other controllers set up and published (relay/library.js) - asked when the chooser opens, never at start.
  const sharedLibrary = createLibraryClient({ url: config.libraryUrl, forwardIp: config.libraryForwardIp });

  const positionsOf = (profile) => new Set(profile.seats.groups.flatMap((g) => g.positions));
  const answerAirport = (ack, result) => typeof ack === 'function' && ack(result.ok ? { ok: true, rev: airportStore.rev() } : result);

  // A new airport: everything derived from the old one is derived again, and the devices reload (they read
  // their profile once, at start).
  airportStore.on('change', (profile) => {
    console.log(`[airport] ${profile.icao} - ${profile.name}`);
    if (!profile.runways.configs.some((c) => c.id === runwayConfig)) {
      runwayConfig = profile.runways.defaultConfig;
      io.emit('runwayConfig:update', runwayConfig);
    }
    onlineStations = onlineStations.filter((p) => positionsOf(profile).has(p));
    io.emit('onlineStations:update', onlineStations);
    whazzup.setAirport(whazzupAirport(profile));
    lastMetar = null;
    lvpActive = false;
    io.emit('lvp:status', { active: false, metar: null });
    pollMetar();
    startGroundSync();
    io.emit('airport:changed', { icao: profile.icao, rev: airportStore.rev() });
  });

  let lastStandsAsk = 0;
  io.on('connection', (socket) => {
    socket.emit('airport:rev', airportStore.rev()); // a device that missed a change reloads (hooks/useAuroraSocket.js)
    socket.emit('diag:update', buildDiag());
    socket.emit('strips:init', store.all());
    socket.emit('waypoints:update', waypointIndex.list());
    socket.emit('connection:status', { connected: auroraConnected });
    socket.emit('runwayConfig:update', runwayConfig);
    socket.emit('atis:runwaySuggestion', lastAtisSuggestion);
    socket.emit('atis:info', lastAtis);
    socket.emit('order:update', order);
    socket.emit('airport:sidTable', sidTable());
    socket.emit('lvp:status', { active: lvpActive, metar: lastMetar });
    socket.emit('standby:update', standbyQueue);
    socket.emit('baylist:update', lastBaylist);
    socket.emit('onlineStations:update', onlineStations);
    socket.emit('airport:airlines', airlinesOfAirport());
    socket.emit('whazzup:pilots', whazzup.getPilotsSnapshot());
    socket.emit('neighborAtc:update', neighborAtc);
    socket.emit('ownCallsign:update', ownCallsign);

    // Settings profiles on the PC: list / load / save, answered through the ack
    // (frontend settings/profileSync.js and the Team tab of the settings menu).
    socket.on('airport:lookup', (payload, ack) => typeof ack === 'function' && ack(lookupAirport(payload?.icao)));

    // The airport profile (airportProfile.js) - read, replace, pick a shipped one, back to Frankfurt. The answer
    // says what is wrong with a refused profile; a change reaches every device as airport:changed.
    socket.on('airport:get', (ack) => typeof ack === 'function' && ack({ profile: airport(), rev: airportStore.rev() }));
    socket.on('airport:library', (ack) => typeof ack === 'function' && ack(airportStore.library()));
    // a suggestion only ({ ok, profile } | { ok: false, error }) - nothing is saved until airport:save
    // (blank: true - for an airport the list does not know, a start to fill in by hand instead of an error)
    socket.on('airport:autofill', (payload, ack) => typeof ack === 'function' && ack(autofill.build(payload?.icao, { blank: payload?.blank === true })));
    // a profile from a file, checked and completed like every profile ({ ok, profile } | { ok: false, error }) - saves nothing
    socket.on('airport:check', (payload, ack) => typeof ack === 'function' && ack(checkAirport(payload?.profile)));
    // the parking positions OpenStreetMap knows around a position, for the wizard's stands page ({ ok, stands } | { ok: false,
    // error }) - only that position leaves the machine; one request every 10 seconds is kind to the public server
    socket.on('airport:stands', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const lat = Number(payload?.lat);
      const lon = Number(payload?.lon);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (lat === 0 && lon === 0)) return ack({ ok: false, error: 'The airport position is missing' });
      if (Date.now() - lastStandsAsk < 10000) return ack({ ok: false, error: 'One request every 10 seconds - wait a moment' });
      lastStandsAsk = Date.now();
      return ack(await fetchStands({ lat, lon }, config.overpassUrl ? { urls: config.overpassUrl } : {}));
    });
    // the shared library: the list, one airport ({ ok, record } - record null when nobody set it up yet), taking a shared
    // airport as ours (checked again like any profile), and publishing ours (a contributor name is optional)
    const answer = (ack) => (result) => typeof ack === 'function' && ack(result);
    socket.on('airport:shared:list', (ack) => sharedLibrary.list().then(answer(ack)));
    socket.on('airport:shared:get', (payload, ack) => sharedLibrary.get(payload?.icao).then(answer(ack)));
    socket.on('airport:shared:use', async (payload, ack) => {
      const result = await sharedLibrary.get(payload?.icao);
      if (result.ok && !result.record) answer(ack)({ ok: false, error: `${String(payload?.icao).toUpperCase()} is not in the library` });
      else if (result.ok) answerAirport(ack, airportStore.set(result.record.profile));
      else answer(ack)(result);
    });
    // publishing takes the profile the setup wizard holds (not saved yet) - without one, the active airport
    socket.on('airport:publish', async (payload, ack) => {
      const profile = payload?.profile ?? airport();
      answer(ack)(await sharedLibrary.publish(profile?.icao, profile, payload?.contributor));
    });
    socket.on('airport:save', (payload, ack) => answerAirport(ack, airportStore.set(payload?.profile)));
    socket.on('airport:use', (payload, ack) => answerAirport(ack, airportStore.use(payload?.icao)));
    socket.on('airport:reset', (ack) => answerAirport(ack, airportStore.reset()));
    socket.on('profile:list', (ack) => typeof ack === 'function' && ack(profiles.list()));
    socket.on('profile:load', (payload, ack) => typeof ack === 'function' && ack(profiles.get(payload?.name)));
    socket.on('profile:save', (payload, ack) => {
      const result = profiles.save(payload?.name, payload?.settings);
      if (!result.ok) console.warn(`[profile] not saved: ${result.error}`);
      if (typeof ack === 'function') ack(result);
    });

    socket.on('client:display', (report) => {
      if (!report || typeof report !== 'object' || JSON.stringify(report).length > 8000) return;
      const key = `${socket.handshake.address}|${String(report.ua || '').slice(0, 120)}`;
      displayReports.delete(key);
      displayReports.set(key, { ip: socket.handshake.address, receivedAt: new Date().toISOString(), ...report });
      if (displayReports.size > 20) displayReports.delete(displayReports.keys().next().value);
    });

    socket.on('runwayConfig:set', (value) => {
      if (!airport().runways.configs.some((c) => c.id === value)) return;
      runwayConfig = value;
      io.emit('runwayConfig:update', runwayConfig);
    });

    // Top-down "who else is staffed" checklist - see `onlineStations` above.
    // The seats are the airport profile's (profile.seats.groups, the same list the frontend's
    // constants/atcPositions.js builds ATC_POSITION_GROUPS from).
    socket.on('onlineStations:set', (value) => {
      if (!Array.isArray(value)) return;
      const known = positionsOf(airport());
      onlineStations = value.filter((p) => known.has(p));
      io.emit('onlineStations:update', onlineStations);
    });

    // Manual drag-order for the Inbound/Outbound lists - see `order` above.
    socket.on('order:set', ({ list, callsigns }) => {
      if (list !== 'inbound' && list !== 'outbound') return;
      if (!Array.isArray(callsigns)) return;
      order[list] = callsigns;
      io.emit('order:update', order);
    });

    // Standby Queue add/remove - see `standbyQueue` above.
    socket.on('standby:add', ({ callsign, reason }) => {
      if (!callsign || standbyQueue.some((e) => e.callsign === callsign)) return;
      standbyQueue.push({ callsign, reason: reason || 'Other', addedAt: Date.now() });
      io.emit('standby:update', standbyQueue);
    });

    socket.on('standby:remove', ({ callsign }) => {
      const idx = standbyQueue.findIndex((e) => e.callsign === callsign);
      if (idx !== -1) standbyQueue.splice(idx, 1);
      io.emit('standby:update', standbyQueue);
    });

    socket.on('strip:setAltitude', async ({ callsign, value }) => {
      try {
        await sync.setAltitude(callsign, value);
      } catch (err) {
        socket.emit('action:error', { action: 'setAltitude', callsign, message: err.message });
      }
    });

    socket.on('strip:setSpeed', async ({ callsign, value }) => {
      try {
        await sync.setSpeed(callsign, value);
      } catch (err) {
        socket.emit('action:error', { action: 'setSpeed', callsign, message: err.message });
      }
    });

    socket.on('strip:setWaypoint', async ({ callsign, value }) => {
      try {
        await sync.setWaypoint(callsign, value);
      } catch (err) {
        socket.emit('action:error', { action: 'setWaypoint', callsign, message: err.message });
      }
    });

    socket.on('strip:requestSquawk', async ({ callsign }) => {
      try {
        await sync.requestSquawk(callsign);
      } catch (err) {
        socket.emit('action:error', { action: 'requestSquawk', callsign, message: err.message });
      }
    });

    // Clear Label: blanks altitude/waypoint/speed in Aurora itself (empty-
    // string argument to each #LB* command - see useAuroraSocket.js's
    // clearLabel comment for the one part of this not independently
    // confirmed against real Aurora yet: #LBALT/#LBSPD's integer typing).
    // Fired in parallel, one failure doesn't block the other two - a
    // partial clear (e.g. Aurora rejects the altitude clear but accepts
    // waypoint/speed) still leaves the strip better than not trying either.
    socket.on('strip:clearLabel', async ({ callsign }) => {
      // The label CLRD APP lit up for is gone - every caller (CLR LBL,
      // RELEASE) routes through here, so the reset lives here once.
      broadcast(store.patchLocal(callsign, { approachCleared: false }));
      const failed = await clearLabels(callsign);
      if (failed) socket.emit('action:error', { action: 'clearLabel', callsign, message: failed.message });
    });

    // Generic local-only patch (VAPP marker, ground status, runway/approach,
    // remembered transfer frequency, ...) - see StripStore.patchLocal.
    socket.on('strip:patchLocal', ({ callsign, patch }) => {
      // taken off the board with the X: the sweep watches it for a hand-back like a released one (hiddenAt)
      const updated = store.patchLocal(callsign, patch?.archived === true ? { ...patch, hiddenAt: Date.now() } : patch);
      if (updated) io.emit('strips:update', updated);
      if (updated) groundSync?.send(callsign, patch);
    });

    socket.on('strip:assume', async ({ callsign }) => {
      try {
        await sync.assumeTraffic(callsign);
      } catch (err) {
        socket.emit('action:error', { action: 'assume', callsign, message: err.message });
      }
    });

    // RELEASE = "done with this strip": the strip leaves the board, the labels
    // are cleared in Aurora, the aircraft is let go. The frontend used to fire
    // release + clearLabel + an archive patch as three independent events, and
    // they raced: a position update that still said "assumed by me" un-hid the
    // strip again, and the label commands (queued behind the release) hit an
    // aircraft that was no longer assumed, so Aurora's refusal popped up as an
    // error. One ordered sequence here instead - labels while still assumed,
    // then the release - and if Aurora refuses the release, the strip is back.
    socket.on('strip:release', async ({ callsign }) => {
      if (!store.get(callsign)) return;
      let labelError;
      const err = await hideWhile(callsign, { assumedAt: null, approachCleared: false }, async () => {
        labelError = await clearLabels(callsign, { onlySet: true });
        await sync.releaseTraffic(callsign);
      });
      const failure = err || labelError;
      if (!failure) return;
      console.warn(`[release] ${callsign}: ${failure.message}`);
      socket.emit('action:error', {
        action: 'release',
        callsign,
        message: err ? failure.message : `Label not cleared: ${failure.message}`,
      });
    });

    // A strip handed on - inbound or outbound - is off the board at once
    // (Clean-Screen-Prinzip), and back if Aurora refuses the hand-off. It comes
    // back by itself when it is handed back (strips/handoffWatch.js).
    socket.on('strip:transfer', async ({ callsign, station }) => {
      const run = () => sync.transferTraffic(callsign, station);
      const err = store.get(callsign) ? await hideWhile(callsign, {}, run) : await run().then(() => null, (e) => e);
      if (err) socket.emit('action:error', { action: 'transfer', callsign, message: err.message });
    });

    socket.on('strip:locate', async ({ callsign }) => {
      try {
        await sync.locateTraffic(callsign);
      } catch (err) {
        socket.emit('action:error', { action: 'locate', callsign, message: err.message });
      }
    });

    socket.on('strip:sendMacro', async ({ callsign, text }) => {
      try {
        await sync.sendTextMacro(callsign, text);
      } catch (err) {
        socket.emit('action:error', { action: 'sendMacro', callsign, message: err.message });
      }
    });

    // /T (text-only) pilots don't have voice - standard instructions go to
    // the primary frequency (#MSGFR) instead of a private tab.
    socket.on('strip:sendPrimaryFrequency', async ({ callsign, text }) => {
      try {
        await sync.sendPrimaryFrequencyMessage(callsign, text);
      } catch (err) {
        socket.emit('action:error', { action: 'sendPrimaryFrequency', callsign, message: err.message });
      }
    });

    // Inbound-only per the brief. Airline code comes from the callsign
    // prefix; Schengen status is derived from the flight's *origin*
    // (strip.departure) since that's what actually determines which side of
    // border control an arriving passenger needs - not the destination
    // (which is EDDF itself for every inbound strip). isSuperHeavy from
    // wakeTurbulence 'J' (Aurora-sourced WTC, not inferred from aircraftType -
    // see WtcBadge.jsx) - A380 and every other Super-category type alike.
    // Every way this can fail tells the controller (a silent return looked like
    // "Ziehen geht nicht"), and a throw never reaches the socket layer - there is
    // no global handler, an uncaught exception would end the whole connector.
    socket.on('strip:assignGate', ({ callsign }) => {
      const fail = (message) => socket.emit('action:error', { action: 'assignGate', callsign, message });
      const strip = store.get(callsign);
      if (!strip) return fail('Strip no longer known - no gate drawn');
      // a profile with gate preferences draws from those of the airline (none for it: type the gate by hand); one without draws a stand nobody has at the moment (stands.js)
      const ownStands = airport().stands ?? [];
      if (!airport().gates?.airlines && !ownStands.length) return fail(`No gate list for ${airport().icao} - type the gate by hand`);
      try {
        const airlineCode = String(callsign).slice(0, 3).toUpperCase();
        const isSchengenFlight = isSchengenAirport(strip.departure);
        const isSuperHeavy = strip.wakeTurbulence === 'J';
        const gate = airport().gates?.airlines
          ? snapToStand(drawGate(airport().gates, airlineCode, isSchengenFlight, isSuperHeavy), ownStands)
          : drawStand(ownStands, new Set(store.all().map((s) => s.gate)));
        if (!gate) {
          return fail(`No gate data for airline ${airlineCode}`);
        }
        broadcast(store.patchLocal(callsign, { gate, gateSource: 'manual', apronArea: apronAreaOf(gate) }));
        pushGate(callsign, gate, socket);
      } catch (err) {
        console.warn(`[gate] draw for ${callsign} failed:`, err);
        fail(`Drawing a gate failed: ${err.message}`);
      }
      return undefined;
    });

    // Free-typed gate override, either direction - the controller must
    // always be able to hand-type a gate (e.g. a real stand this tool's
    // charts don't know about) regardless of what the automatic draw
    // (inbound, above) or live-position auto-detection (outbound, see the
    // whazzup 'update' handler up top) last set. Tagged 'manual' - the same
    // tag the inbound draw already uses - so outbound auto-detection leaves
    // it alone from here on, exactly like it already does for that draw.
    // Both draw and manual entry are also sent to Aurora (pushGate).
    socket.on('strip:setGateManual', ({ callsign, gate }) => {
      // `;` and line breaks are the packet's own delimiters (the value goes to
      // Aurora as #LBGTE): stripped, then trimmed to a sane plain-text value.
      const clean = String(gate || '').replace(/[;\r\n]/g, '').trim().toUpperCase().slice(0, 8);
      if (!clean) return;
      try {
        const updated = store.patchLocal(callsign, {
          gate: clean,
          gateSource: 'manual',
          apronArea: apronAreaOf(clean),
        });
        if (updated) {
          broadcast(updated);
          pushGate(callsign, clean, socket);
        } else socket.emit('action:error', { action: 'setGate', callsign, message: 'Strip no longer known - gate not set' });
      } catch (err) {
        console.warn(`[gate] manual set for ${callsign} failed:`, err);
        socket.emit('action:error', { action: 'setGate', callsign, message: `Setting the gate failed: ${err.message}` });
      }
    });

    // Fresh #TRPOS right now (broadcast like any position update) - the PUSH
    // squawk check must not judge a code the sweep read a while ago.
    socket.on('strip:refreshPosition', ({ callsign }) => {
      sync.refreshPosition(callsign).catch((err) => {
        socket.emit('action:error', { action: 'refreshPosition', callsign, message: err.message });
      });
    });

    socket.on('strip:fetchFlightPlan', ({ callsign }) => {
      sync.fetchFlightPlan(callsign).catch((err) => {
        socket.emit('action:error', { action: 'fetchFlightPlan', callsign, message: err.message });
      });
    });

    // Baylist coordination. The protocol doc only says these are "sent via
    // PM" with a terse example syntax ("BAY offer/revise CallSign;Text1;
    // Text2;", "accept CallSign", "reject CallSign") - implemented as literal
    // #MSGPM text to the target ATC station's callsign, since that's Aurora's
    // only documented free-text channel and IVAO's PM system addresses any
    // connected callsign, pilot or ATC. Best-effort against a thin spec, see
    // README known limitations.
    //
    // NOT literal semicolons though: AuroraClient.sanitizeField strips ';'
    // from every argument (it's the packet's own field delimiter - a raw one
    // in the text would corrupt the #MSGPM;target;text framing itself), which
    // silently mangled "BAY offer X;Y;Z;" into a run-together, unreadable
    // string. " / " keeps the pieces distinguishable and survives sanitizing.
    socket.on('baylist:respond', async ({ station, callsign, action, text1, text2 }) => {
      try {
        if (action === 'accept') await sync.sendTextMacro(station, `accept ${callsign}`);
        else if (action === 'reject') await sync.sendTextMacro(station, `reject ${callsign}`);
        else if (action === 'adjust') await sync.sendTextMacro(station, `BAY revise ${callsign} / ${text1 || ''} / ${text2 || ''}`);
      } catch (err) {
        socket.emit('action:error', { action: 'baylistRespond', callsign, message: err.message });
      }
    });

    socket.on('baylist:request', async ({ station, callsign, text1, text2 }) => {
      try {
        await sync.sendTextMacro(station, `BAY offer ${callsign} / ${text1 || ''} / ${text2 || ''}`);
      } catch (err) {
        socket.emit('action:error', { action: 'baylistRequest', callsign, message: err.message });
      }
    });

    // Emergency coordination: notifies whoever is currently in the merged
    // neighbor-ATC cache (Aurora #ATC/#ATCT + IVAO Whazzup, see
    // recomputeNeighborAtc above) as a stand-in for "adjacent active
    // controllers", since true handoff-chain adjacency would need this
    // connector's own station identity, which #CONN's documented ambiguity
    // (see README) means it deliberately doesn't try to determine. Reads the
    // background cache rather than fetching fresh - at most
    // neighborAtcIntervalMs stale, which is fine for "who's nearby" and
    // avoids adding more Aurora traffic at the exact moment (an emergency)
    // the connection least needs it.
    //
    // `stations` (from the client's own XFER-Filter - see FlightStrip.jsx)
    // narrows this further to only the neighbors that controller has marked
    // visible/relevant; a station they've hidden from the Transfer dropdown
    // gets no emergency push either. Intersected against the server's own
    // neighborAtc cache rather than trusted wholesale - this only ever
    // narrows who gets notified, never adds a target the cache doesn't
    // itself currently believe is online. No `stations` (or none of them
    // matching) means nobody gets notified - fails toward under-, not
    // over-notifying, matching what the filter is there for.
    socket.on('emergency:notifyAdjacent', async ({ callsign, text, stations }) => {
      try {
        const allowed = new Set(Array.isArray(stations) ? stations : []);
        const targets = neighborAtc.filter((s) => allowed.has(s.station));
        await Promise.all(targets.map((s) => sync.sendTextMacro(s.station, text).catch(() => {})));
      } catch (err) {
        socket.emit('action:error', { action: 'notifyAdjacent', callsign, message: err.message });
      }
    });
  });

  // The airport profile every device boots with (frontend airport/loader.js) - read once at start, never cached.
  app.get('/airport.json', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ ...airport(), rev: airportStore.rev() });
  });
  app.get('/api/health', (req, res) => res.json({ ok: true, auroraConnected, airport: airport().icao })); // airport: the relay's statistics (relay/stats.js)
  app.get('/api/strips', (req, res) => res.json(store.all()));
  app.get('/api/waypoints', (req, res) => res.json(waypointIndex.list()));
  app.get('/api/displays', (req, res) => res.json([...displayReports.values()]));

  // SPA fallback - must be the very last route. This app has no client-side
  // router today (one page), but a hard refresh or a bookmarked deep link
  // still needs to resolve to something other than Express's default 404,
  // and costs nothing to have ready for whenever that changes.
  if (servesOwnFrontend) {
    app.get('*', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
  }

  client.connect();
  sync.start();
  whazzup.start();

  return httpServer;
}

module.exports = createServer;
