import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { airport } from '../airport/profile.js';
import { t } from '../i18n/index.js';

// Defaulting to window.location.hostname (rather than "localhost") means this
// works both when opened on the dev machine and when opened from the iPad via
// the machine's LAN IP, without any per-device configuration.
//
// import.meta.env.PROD (Vite's own build-mode flag) distinguishes the two
// real deployments: in dev, Vite serves the frontend itself on its own port
// (5173) while the backend listens separately on :4000, so the two must
// stay hardcoded-apart. In a production build (see README "Standalone .exe
// Release"), the backend serves this same build itself on ONE port - which
// the end user can change (SERVER_PORT) - so the only correct answer is
// "wherever this page was actually loaded from", not a baked-in :4000 that
// would silently break the moment someone changes that port.
const backendUrl =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.PROD ? window.location.origin : `http://${window.location.hostname}:4000`);
// The socket lives in the page's own directory: "/" when the connector serves the page itself,
// "/s/<session>/" behind the relay (backend/src/relay/broker.js) - vite.config.js builds with
// relative paths for the same reason.
const socketPath = import.meta.env.PROD ? `${new URL('.', window.location.href).pathname}socket.io` : '/socket.io';

// One round trip that expects an answer (a socket.io acknowledgement); rejects when there is none.
const askWithin = (ms) => (socket, event, ...args) =>
  new Promise((resolve, reject) => {
    if (!socket?.connected) {
      reject(new Error(t('No connection to the connector')));
      return;
    }
    socket.timeout(ms).emit(event, ...args, (err, answer) => (err ? reject(new Error(t('No answer from the connector'))) : resolve(answer)));
  });
const ask = askWithin(5000);
// the shared airport library answers through the relay (backend/src/libraryClient.js waits up to 8 s for it)
const askRelay = askWithin(12000);
// the stands from OpenStreetMap (backend/src/stands.js waits up to 25 s for the public server)
const askSlow = askWithin(35000);

export function useAuroraSocket() {
  const socketRef = useRef(null);
  const [strips, setStrips] = useState(new Map());
  const [waypoints, setWaypoints] = useState([]);
  const [auroraConnected, setAuroraConnected] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastError, setLastError] = useState(null);
  const [runwayConfig, setRunwayConfigState] = useState(airport().runways.defaultConfig);
  const [atisSuggestion, setAtisSuggestion] = useState(null);
  const [atisInfo, setAtisInfo] = useState(null);
  const [order, setOrder] = useState({ inbound: [], outbound: [] });
  const [sidTable, setSidTable] = useState({});
  const [lvpStatus, setLvpStatus] = useState({ active: false, metar: null });
  const [baylist, setBaylist] = useState([]);
  const [standbyQueue, setStandbyQueue] = useState([]);
  const [onlineStations, setOnlineStationsState] = useState([]);
  const [whazzupPilots, setWhazzupPilots] = useState({});
  const [airlines, setAirlines] = useState({});
  const [neighborAtc, setNeighborAtc] = useState([]);
  const [ownCallsign, setOwnCallsign] = useState(null);
  const [diag, setDiag] = useState(null);

  useEffect(() => {
    const socket = io(backendUrl, { transports: ['websocket', 'polling'], path: socketPath });
    socketRef.current = socket;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    // The airport profile is read once, at start (main.jsx): when the connector's airport is not the one this page
    // booted with, the page loads again. 'airport:changed' = somebody saved a new airport; 'airport:rev' (at every
    // connect) = this page missed that. The second one reloads once a minute at most - a profile that cannot be
    // fetched must never turn this into a loop.
    socket.on('airport:changed', () => setTimeout(() => window.location.reload(), 300));
    socket.on('airport:rev', (rev) => {
      if (rev === airport().rev) return;
      try {
        if (Date.now() - Number(sessionStorage.getItem('aurora-connector.airportReload') || 0) < 60000) return;
        sessionStorage.setItem('aurora-connector.airportReload', String(Date.now()));
      } catch {
        // no storage: reload anyway
      }
      window.location.reload();
    });

    socket.on('strips:init', (list) => {
      setStrips(new Map(list.map((s) => [s.callsign, s])));
    });

    socket.on('strips:update', (strip) => {
      setStrips((prev) => {
        const next = new Map(prev);
        next.set(strip.callsign, strip);
        return next;
      });
    });

    socket.on('strips:remove', (callsign) => {
      setStrips((prev) => {
        const next = new Map(prev);
        next.delete(callsign);
        return next;
      });
    });

    socket.on('waypoints:update', (list) => setWaypoints(list));
    socket.on('connection:status', ({ connected }) => setAuroraConnected(connected));
    // Runway config is genuinely shared/global (see server.js) - every client
    // reflects whatever any controller last set it to.
    socket.on('runwayConfig:update', (value) => setRunwayConfigState(value));
    // Informational only - never auto-applies, see App.jsx's suggestion banner.
    socket.on('atis:runwaySuggestion', (value) => setAtisSuggestion(value));
    // EDDF's current ATIS information letter { letter, station, timestamp } or
    // null (no ATIS published) - shown in the header left of the wind.
    socket.on('atis:info', (value) => setAtisInfo(value || null));
    // Shared drag-order for the Inbound/Outbound lists.
    socket.on('order:update', (value) => setOrder(value));
    // Real SID data parsed from QV_EDDF_AIRAC2513.pdf at backend startup -
    // see eddfProcedures.suggestSid(), which prefers this over its static
    // fallback table whenever an entry is present.
    socket.on('airport:sidTable', (value) => setSidTable(value || {}));
    // LVP (Low Visibility Procedures) - derived server-side from EDDF's own
    // METAR (#METAR), see backend/src/aurora/metarLvp.js.
    socket.on('lvp:status', (value) => setLvpStatus(value || { active: false, metar: null }));
    // Aurora's native sector-coordination list (#BAY) - whole list, filtered
    // client-side per strip/role (see BaylistCoordControl.jsx).
    socket.on('baylist:update', (value) => setBaylist(value || []));
    // Shared Standby Queue - see standbyAdd/standbyRemove below.
    socket.on('standby:update', (value) => setStandbyQueue(value || []));
    // Top-down "who else is staffed" checklist - see constants/topDown.js.
    socket.on('onlineStations:update', (value) => setOnlineStationsState(value || []));
    // Whole-network live pilot snapshot from the IVAO Tracker API, keyed by
    // callsign - refreshed on Whazzup's own real poll cadence (see
    // backend/src/ivao/WhazzupClient.js's 'update' event). Preferred source
    // for live GS/position display and the QDM tool over Aurora's own
    // #TRPOS, per the brief.
    socket.on('whazzup:pilots', (value) => setWhazzupPilots(value || {}));
    // Airline code -> name, extracted from GL_EDDF_AIRAC2606.pdf's own text
    // (not a hardcoded lookup table) - see FlightStrip.jsx's airline-name display.
    socket.on('airport:airlines', (value) => setAirlines(value || {}));
    // "Who's online" for the Transfer popover / Baylist COORD form - backend
    // polls Aurora + IVAO Whazzup in the background and pushes here (see
    // server.js's recomputeNeighborAtc); TransferControl/BaylistCoordControl/
    // TransferVisibilityMenu read this directly instead of fetching on open,
    // so those dropdowns open with zero perceived latency.
    socket.on('neighborAtc:update', (value) => setNeighborAtc(value || []));
    // Own connected station callsign (Aurora's #CONN) - see
    // AuroraSyncService.getOwnCallsign's comment for the response-code
    // caveat. Drives auto ATC-position detection (App.jsx) and "assumed by
    // me" vs "assumed by someone else" (FlightStrip.jsx). null until Aurora
    // answers (or if #CONN itself is unavailable) - every consumer must
    // treat that as "unknown", not "nobody".
    socket.on('ownCallsign:update', (value) => setOwnCallsign(value || null));
    // Diagnostics tab of the settings menu - server timestamps of the last
    // real answer per source (see server.js buildDiag). receivedAt lets the
    // tab keep counting the ages up between two pushes.
    socket.on('diag:update', (value) => setDiag({ ...value, receivedAt: Date.now() }));

    // Handoff actions in particular can legitimately fail (e.g. another
    // controller already has the aircraft assumed) - surface it instead of
    // a silent no-op tap.
    socket.on('action:error', (payload) => setLastError({ ...payload, id: Date.now() }));

    return () => socket.disconnect();
  }, []);

  const actions = useMemo(
    () => ({
      setAltitude: (callsign, value) => socketRef.current?.emit('strip:setAltitude', { callsign, value }),
      setSpeed: (callsign, value) => socketRef.current?.emit('strip:setSpeed', { callsign, value }),
      setWaypoint: (callsign, value) => socketRef.current?.emit('strip:setWaypoint', { callsign, value }),
      requestSquawk: (callsign) => socketRef.current?.emit('strip:requestSquawk', { callsign }),
      // Generic local-only annotation patch - VAPP marker, ground-status
      // steps, runway/approach/gate/crossing-point assignment, remembered
      // transfer frequency. None of these touch Aurora; see StripStore.patchLocal.
      patchLocal: (callsign, patch) => socketRef.current?.emit('strip:patchLocal', { callsign, patch }),
      // VAPP used to be a local-only reminder flag; per the current brief,
      // Assigned Speed (including VAPP) must now overwrite Aurora's real
      // #SPD too. There's still no numeric VAPP value (see SpeedPicker), so
      // this rides as a literal " VAPP" text suffix on whatever's already in
      // the speed label - toggling it on appends the suffix, off strips it -
      // and vappAssigned is derived from that text rather than tracked
      // separately, so it can never drift from what Aurora actually has.
      toggleVapp: (callsign, currentValue) => {
        const has = /\bVAPP\b/i.test(currentValue || '');
        const base = (currentValue || '').replace(/\s*\bVAPP\b\s*/i, '').trim();
        const next = has ? base : `${base ? `${base} ` : ''}VAPP`;
        socketRef.current?.emit('strip:setSpeed', { callsign, value: next });
      },
      assume: (callsign) => socketRef.current?.emit('strip:assume', { callsign }),
      release: (callsign) => socketRef.current?.emit('strip:release', { callsign }),
      // The strip leaves the board with the hand-off - done by the server,
      // undone if Aurora refuses it.
      transfer: (callsign, station) => socketRef.current?.emit('strip:transfer', { callsign, station }),
      setRunwayConfig: (value) => socketRef.current?.emit('runwayConfig:set', value),
      setOrder: (list, callsigns) => socketRef.current?.emit('order:set', { list, callsigns }),
      locate: (callsign) => socketRef.current?.emit('strip:locate', { callsign }),
      sendMacro: (callsign, text) => socketRef.current?.emit('strip:sendMacro', { callsign, text }),
      fetchFlightPlan: (callsign) => socketRef.current?.emit('strip:fetchFlightPlan', { callsign }),
      // One fresh #TRPOS right now (the PUSH squawk check - see FlightStrip).
      refreshPosition: (callsign) => socketRef.current?.emit('strip:refreshPosition', { callsign }),
      // Inbound-only (see GateField/FlightStrip) - looks up the real gate
      // list parsed from GL_EDDF_AIRAC2606.pdf server-side.
      assignGate: (callsign) => socketRef.current?.emit('strip:assignGate', { callsign }),
      // Free-typed override, both directions - always wins over the draw
      // above or outbound's live-position auto-detection (see GateField).
      setGateManual: (callsign, gate) => socketRef.current?.emit('strip:setGateManual', { callsign, gate }),
      // /T (text-only, per Aurora's native voice-capability field - see
      // isTextOnlyPilot) pilots have no radio - standard instructions go out
      // over the primary frequency (#MSGFR) instead of a private tab.
      sendPrimaryFrequency: (callsign, text) =>
        socketRef.current?.emit('strip:sendPrimaryFrequency', { callsign, text }),
      // Baylist (#BAY) sector coordination - see BaylistCoordControl.jsx.
      baylistRespond: (station, callsign, action, text1, text2) =>
        socketRef.current?.emit('baylist:respond', { station, callsign, action, text1, text2 }),
      baylistRequest: (station, callsign, text1, text2) =>
        socketRef.current?.emit('baylist:request', { station, callsign, text1, text2 }),
      // stations: which callsigns to actually push to - the caller (FlightStrip)
      // computes this from neighborAtc intersected with the XFER-Filter's
      // visibleStations, so a station not in that filter doesn't get
      // emergency traffic either. server.js intersects
      // this against its own neighborAtc cache rather than trusting it blindly.
      notifyAdjacent: (callsign, text, stations) =>
        socketRef.current?.emit('emergency:notifyAdjacent', { callsign, text, stations }),
      // Standby Queue - shared, backend-held list of {callsign, reason}.
      standbyAdd: (callsign, reason) => socketRef.current?.emit('standby:add', { callsign, reason }),
      standbyRemove: (callsign) => socketRef.current?.emit('standby:remove', { callsign }),
      // Top-down "who else is staffed" checklist - see constants/topDown.js.
      setOnlineStations: (positions) => socketRef.current?.emit('onlineStations:set', positions),
      // Blanks altitude/speed/waypoint both in this tool's own strip AND in
      // Aurora itself (empty-string argument - AuroraClient.send() has always
      // deliberately allowed '' through as "a legitimate value, e.g. clearing
      // a field", though this is the first feature to actually exercise that
      // for #LBALT/#LBSPD specifically; unlike #LBWP's plain string type,
      // both are documented as strictly integer-typed, the same class of
      // "wrong argument type" issue #LBALT's T&G/LAPP bug turned out to be -
      // flagging this as the one part of this feature not independently
      // confirmed against real Aurora yet).
      clearLabel: (callsign) => socketRef.current?.emit('strip:clearLabel', { callsign }),
      // this device's numbers for the top of the screen (utils/displayReport.js) - readable at GET /api/displays
      reportDisplay: (report) => socketRef.current?.emit('client:display', report),
      // Answers (promises): { city, country } of an airport the German table lacks, or null
      // (backend/src/airports.js).
      lookupAirport: (icao) => ask(socketRef.current, 'airport:lookup', { icao }),
      // The airport profile (backend/src/airportProfile.js, settings tab "Airport"): the shipped ones
      // [{ icao, name, ... }] / { ok, rev } or { ok: false, error: 'what is wrong' }. A change reaches every device
      // as airport:changed and they reload.
      airportLibrary: () => ask(socketRef.current, 'airport:library'),
      saveAirport: (profile) => ask(socketRef.current, 'airport:save', { profile }),
      useAirport: (icao) => ask(socketRef.current, 'airport:use', { icao }),
      resetAirport: () => ask(socketRef.current, 'airport:reset'),
      // The setup wizard (components/airport/): a first profile from the airport list { ok, profile, blank? } - blank = a start to
      // fill in by hand for an airport the list lacks; and the shared library on the relay { ok, airports } / { ok, record|null }
      // / publishing { ok, result: 'created' | 'updated' | 'unchanged' | 'pending', ... }. Nothing leaves the PC before somebody asks.
      autofillAirport: (icao, blank = false) => ask(socketRef.current, 'airport:autofill', { icao, blank }),
      checkAirport: (profile) => ask(socketRef.current, 'airport:check', { profile }),
      // the parking positions OpenStreetMap has around a position { ok, stands: [{ id, lat, lon }] } | { ok: false, error }
      fetchStands: (lat, lon) => askSlow(socketRef.current, 'airport:stands', { lat, lon }),
      sharedAirports: () => askRelay(socketRef.current, 'airport:shared:list'),
      sharedAirport: (icao) => askRelay(socketRef.current, 'airport:shared:get', { icao }),
      useSharedAirport: (icao) => askRelay(socketRef.current, 'airport:shared:use', { icao }),
      publishAirport: (profile, contributor) => askRelay(socketRef.current, 'airport:publish', { profile, contributor }),
      // Settings profiles kept on the connector PC (backend/src/profiles.js, settings/profileSync.js):
      // [{ name, savedAt }] / { ok, settings, ... } / { ok, name, savedAt } (or { ok: false, error }).
      listProfiles: () => ask(socketRef.current, 'profile:list'),
      loadProfile: (name) => ask(socketRef.current, 'profile:load', { name }),
      saveProfile: (name, settings) => ask(socketRef.current, 'profile:save', { name, settings }),
    }),
    []
  );

  const stripList = useMemo(() => Array.from(strips.values()), [strips]);

  return {
    strips: stripList,
    waypoints,
    auroraConnected,
    socketConnected,
    lastError,
    runwayConfig,
    atisSuggestion,
    atisInfo,
    order,
    sidTable,
    lvpStatus,
    baylist,
    standbyQueue,
    onlineStations,
    whazzupPilots,
    airlines,
    neighborAtc,
    ownCallsign,
    diag,
    actions,
  };
}
