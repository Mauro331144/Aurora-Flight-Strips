import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuroraSocket } from './hooks/useAuroraSocket.js';
import { useAudioAlerts } from './hooks/useAudioAlerts.js';
import { useRepeatWhile } from './hooks/useRepeatWhile.js';
import { useTheme } from './hooks/useTheme.js';
import AppHeader from './components/AppHeader.jsx';
import InboundOutboundBoard from './components/InboundOutboundBoard.jsx';
import StandbyQueuePanel from './components/StandbyQueuePanel.jsx';
import GlobalFallbackList from './components/GlobalFallbackList.jsx';
import QdmBanner from './components/QdmBanner.jsx';
import EmergencyBanner from './components/EmergencyBanner.jsx';
import SettingsMenu from './components/settings/SettingsMenu.jsx';
import AirportBanner from './components/airport/AirportBanner.jsx';
import { useAtcPosition } from './components/ATCPositionSelector.jsx';
import { roleGroupFor, ATC_POSITION_GROUPS, guessAtcPositionFromCallsign } from './constants/atcPositions.js';
import { effectiveSlicesFor } from './constants/topDown.js';
import { parseCoord, greatCircle } from './utils/geo.js';
import { visibleColumns } from './utils/boardColumns.js';
import { resolveSeatView } from './utils/seatView.js';
import { windReport } from './utils/windComponents.js';
import { displayReport } from './utils/displayReport.js';
import { pendingAlerts, pruneAcks } from './utils/pendingAlerts.js';
import { useSetting } from './settings/store.js';
import { startAutosave } from './settings/profileSync.js';
import { airport, isNearbyStation } from './airport/profile.js';

import { t } from './i18n/index.js';
// Settings "Größe": the board area (not the header) is scaled as a whole, text
// and tap targets alike - CSS zoom, because most sizes in the strips are px.
const SIZE_ZOOM = { compact: 0.88, normal: 1, large: 1.2 };
// Settings "Nachtabdunkelung": a black veil over everything, popovers included.
const DIM_OPACITY = { light: 0.25, strong: 0.5 };

export default function App() {
  const {
    strips,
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
    actions: socketActions,
  } = useAuroraSocket();
  const [atcPosition, setAtcPosition] = useAtcPosition();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsStart, setSettingsStart] = useState('view'); // the tab the menu opens with (the airport banner: 'airport')
  const openSettings = (tab) => {
    setSettingsStart(tab);
    setSettingsOpen(true);
  };
  const viewSettings = useSetting((s) => s.view);
  const boardSettings = useSetting((s) => s.board);
  const windowMin = boardSettings.inboundWindowMin;
  const sound = useSetting((s) => s.sound);
  const dim = useSetting((s) => s.colors.dim);

  // Emergencies this device has acknowledged (opening the strip's emergency
  // box or the banner's QUITTIEREN) - device-local on purpose, see
  // utils/pendingAlerts.js. Handed to the strips as one more action.
  const [ackedEmergencies, setAckedEmergencies] = useState(() => new Set());
  const ackEmergency = useCallback(
    (callsign) => setAckedEmergencies((prev) => (prev.has(callsign) ? prev : new Set(prev).add(callsign))),
    []
  );
  const actions = useMemo(() => ({ ...socketActions, ackEmergency }), [socketActions, ackEmergency]);

  // Third live-test round: the controller's own station must never appear
  // as a transfer/COORD/emergency-notify target - filtered once here at the
  // source, so every consumer (XFER-Filter menu, Next-ATC dropdown, COORD
  // form, emergency push) automatically never sees it rather than each one
  // needing its own ownCallsign check. neighborAtc itself doesn't exclude
  // it (Aurora's #ATC "everyone online" legitimately includes the
  // connected controller's own station), so this is real filtering, not
  // documentation of already-guaranteed behavior.
  const visibleNeighborAtc = useMemo(
    () => neighborAtc.filter((s) => s.station !== ownCallsign),
    [neighborAtc, ownCallsign]
  );

  // Auto ATC-position detection from the connected station callsign (#CONN)
  // - per the brief, applied every time ownCallsign resolves/changes (not
  // just once at mount), so logging into Aurora under a different position
  // mid-session is reflected here too, overriding whatever was persisted
  // from last time rather than only applying on a genuinely first run. Only
  // acts when guessAtcPositionFromCallsign actually recognizes the callsign
  // (see its own comment for how conservative that is) - an unrecognized or
  // still-unknown callsign leaves the current/persisted selection alone.
  useEffect(() => {
    const guessed = guessAtcPositionFromCallsign(ownCallsign);
    if (guessed) setAtcPosition(guessed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownCallsign]);
  const [showFallback, setShowFallback] = useState(false);
  const audio = useAudioAlerts();
  const theme = useTheme();

  // Zen-mode header collapse - maximizes vertical space for the strips on
  // an iPad. Persisted like the other header-level prefs (theme, sound
  // categories, XFER filter) since this is a standing preference, not
  // per-session state. Defaults to expanded so an existing user's first
  // load after this feature ships looks exactly like before, not suddenly
  // collapsed.
  const MENU_EXPANDED_KEY = 'aurora-connector.menuExpanded';
  const [isMenuExpanded, setIsMenuExpanded] = useState(() => {
    try {
      const saved = localStorage.getItem(MENU_EXPANDED_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  function toggleMenuExpanded() {
    setIsMenuExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MENU_EXPANDED_KEY, String(next));
      } catch {
        // Private-browsing/storage-disabled - the choice just won't persist across reloads.
      }
      return next;
    });
  }

  // Global XFER-dropdown visibility filter - which online neighbor stations
  // to actually show in every strip's NEXT-ATC dropdown, configured once
  // here (see TransferVisibilityMenu.jsx in the header) instead of each
  // strip keeping its own local copy.
  //
  // An INCLUDE list (visibleStations), not the exclude list this used to
  // be - deliberately: an exclude list has no way to represent "a station
  // that logs in mid-session starts OUT, until I manually add it", since a
  // station that didn't exist yet when the exclude set was built was never
  // in it, and therefore reads as "not excluded" (visible) by default the
  // moment it appears - exactly the "a newly-connected controller silently
  // lands on my transfer list" bug the first live-test reported. An include
  // list has the opposite, correct default: anything not explicitly in it
  // is hidden, brand new station or not.
  //
  // Auto-tracks whoever's online (adds AND removes as neighborAtc itself
  // changes) until the controller manually touches the XFER-FILTER menu
  // once - not just on the very first neighborAtc update, which can easily
  // be an incomplete snapshot: the background poll behind neighborAtc merges
  // two independently-ticking sources (Aurora's #ATC/#ATCT and the IVAO
  // Whazzup tracker, see server.js's recomputeNeighborAtc) that don't both
  // report in on the same tick, so "the first update" was sometimes missing
  // stations the Aurora side simply hadn't polled yet at that exact moment -
  // caught live during this round's own testing. Auto-tracking right up
  // until a real manual edit both fixes that race AND matches the brief
  // more literally than a single snapshot would: "current online neighbors"
  // means whatever's actually online by the time the controller looks at
  // this, not whatever happened to exist in the first few hundred
  // milliseconds after the page loaded. EXCLUDED_AUTO_KEY (below) is what
  // implements "don't re-add a station I specifically unchecked" - per-
  // station, not a single flag that would also freeze out future logins.
  const VISIBLE_STATIONS_KEY = 'aurora-connector.transferVisibleStations';
  // Per-station opt-out (fifth round) - replaces the old single "any manual
  // edit ever -> stop ALL auto-adding forever" flag, which meant unchecking
  // one noisy station also froze out every genuinely new EDDF_/EDGG_ login
  // for the rest of the session. Only stations the controller explicitly
  // unchecked stay excluded; anything else keeps auto-joining.
  const EXCLUDED_AUTO_KEY = 'aurora-connector.transferExcludedAuto';
  const [visibleStations, setVisibleStationsState] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(VISIBLE_STATIONS_KEY) || '[]'));
    } catch {
      return new Set();
    }
  });
  const [excludedAuto, setExcludedAuto] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(EXCLUDED_AUTO_KEY) || '[]'));
    } catch {
      return new Set();
    }
  });

  // manual: true for an actual controller edit (TransferVisibilityMenu's
  // onChange) - false for the auto-tracking effect below. On a manual edit,
  // diffs against the previous set to learn which EDDF_/EDGG_ station was
  // just opted out of (or back into) auto-inclusion.
  function updateVisibleStations(next, { manual = true } = {}) {
    if (manual) {
      setExcludedAuto((prevExcluded) => {
        const nextExcluded = new Set(prevExcluded);
        for (const station of visibleStations) {
          if (!next.has(station) && isNearbyStation(station)) {
            nextExcluded.add(station); // just unchecked - stop auto-re-adding it
          }
        }
        for (const station of next) {
          if (!visibleStations.has(station)) nextExcluded.delete(station); // re-added - allow auto again
        }
        try {
          localStorage.setItem(EXCLUDED_AUTO_KEY, JSON.stringify([...nextExcluded]));
        } catch {
          // Private-browsing/storage-disabled - the exclusion just won't persist across reloads.
        }
        return nextExcluded;
      });
    }
    setVisibleStationsState(next);
    try {
      localStorage.setItem(VISIBLE_STATIONS_KEY, JSON.stringify([...next]));
    } catch {
      // Private-browsing/storage-disabled - the filter just won't persist across reloads.
    }
  }

  // Keeps auto-adding EDDF_/EDGG_ stations (Frankfurt's own tower-family
  // positions plus Langen Center) as they come online, for the life of the
  // session - not just once at mount (fifth round: a global "manual edit
  // happened, stop auto-adding forever" flag meant unchecking one noisy
  // station also silently stopped every genuinely new login from joining).
  // Only ever adds - never removes a station the controller added another
  // way, and never re-adds one in excludedAuto (their explicit opt-out).
  useEffect(() => {
    const missing = visibleNeighborAtc.filter(
      (s) =>
        isNearbyStation(s.station) &&
        !excludedAuto.has(s.station) &&
        !visibleStations.has(s.station)
    );
    if (missing.length === 0) return;
    const next = new Set(visibleStations);
    missing.forEach((s) => next.add(s.station));
    updateVisibleStations(next, { manual: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleNeighborAtc, excludedAuto]);

  // QDM/distance tool - up to two callsigns, in selection order. Purely
  // local: a measurement aid for whoever's looking, not a shared clearance,
  // so (unlike runwayConfig/order) it deliberately isn't synced via
  // Socket.io - same treatment as the per-device ATC Position choice.
  const [qdmPair, setQdmPair] = useState([]);

  // Stable reference (empty deps - only ever touches setQdmPair's own
  // functional-update form, no other reactive value read directly): this
  // flows all the way down into every FlightStrip's onQdmToggle prop (see
  // InboundOutboundBoard's stripProps), which is now memoized - a fresh
  // function identity here on every App.jsx render would have defeated that
  // memoization for every single strip, every single render, regardless of
  // whether anything relevant to that strip actually changed.
  const handleQdmToggle = useCallback((callsign) => {
    setQdmPair((prev) => {
      if (prev.includes(callsign)) return prev.filter((cs) => cs !== callsign);
      if (prev.length >= 2) return prev; // ignore a third pick until one of the two is cleared
      return [...prev, callsign];
    });
  }, []);

  // If either tracked aircraft's strip disappears entirely (left radar
  // range, position/flight-plan expired) there would be no more banner to
  // click - the brief's one sanctioned "kill switch" - so the pair resets
  // itself rather than leaving the other strip's anchor button stuck active
  // forever.
  useEffect(() => {
    if (qdmPair.length === 0) return;
    const stillPresent = qdmPair.every((cs) => strips.some((s) => s.callsign === cs));
    if (!stillPresent) setQdmPair([]);
  }, [strips, qdmPair]);

  // Live coordinates for one callsign, preferring the IVAO Tracker API (per
  // the brief - both for accuracy and so this recomputes on Whazzup's own
  // tick, not Aurora's) and falling back to Aurora's own #TRPOS lat/lon if
  // the callsign isn't currently findable on the wider network - e.g. every
  // mock-server test flight, which only exists in the local Aurora
  // simulator and never appears on the real IVAO network at all (see
  // README known limitations for how this was verified).
  function liveCoords(callsign) {
    const pilot = whazzupPilots[callsign];
    if (pilot && pilot.latitude != null && pilot.longitude != null) {
      return { lat: pilot.latitude, lon: pilot.longitude };
    }
    const strip = strips.find((s) => s.callsign === callsign);
    if (!strip) return null;
    const lat = parseCoord(strip.latitude);
    const lon = parseCoord(strip.longitude);
    return lat === null || lon === null ? null : { lat, lon };
  }

  // Recomputed whenever `strips` OR `whazzupPilots` changes - the latter is
  // what actually ticks on every real Whazzup poll (see
  // backend/src/ivao/WhazzupClient.js's 'update' event / server.js's
  // whazzup:pilots broadcast), satisfying "updates on every Tracker-API
  // tick" directly through normal React re-rendering, no separate timer.
  // Real Haversine great-circle math (utils/geo.js), not an approximation.
  const qdmResult = useMemo(() => {
    if (qdmPair.length !== 2) return null;
    const [csA, csB] = qdmPair;
    const a = liveCoords(csA);
    const b = liveCoords(csB);
    if (!a || !b) return null;
    const { distanceNm, magneticBearingDeg } = greatCircle(a.lat, a.lon, b.lat, b.lon);
    return { callsignA: csA, callsignB: csB, distanceNm, magneticBearingDeg };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qdmPair, strips, whazzupPilots]);

  // Sound triggers live here (not deep in CrossingPointControl/
  // BaylistCoordControl) so "did this just change" can be judged against a
  // real previous snapshot instead of re-firing on every unrelated re-render
  // those components go through (e.g. every position poll touches the
  // `strips` array reference). REQ CROSS only matters to Tower, an incoming
  // Baylist offer only to Approach - gated by role since neither event
  // carries a station identity this tool can resolve to "is this for me"
  // any more precisely (see README, #CONN).
  const prevCrossingRef = useRef(new Map());
  const prevBaylistKeysRef = useRef(new Set());
  const prevEmergencyRef = useRef(new Set());
  const prevInboundRef = useRef(new Set());
  const myGroup = roleGroupFor(atcPosition);

  // Only worth showing when it's actually informative: a Gesamt seat that's
  // ceded a specific sibling slice to someone else (see topDown.js's
  // effectiveSlicesFor) - silent both in the common "nobody else online"
  // case AND for a seat that simply holds a specific (non-Gesamt) position
  // as its normal, ordinary job - that's not "partial", that's just what
  // they're working, and effectiveSlicesFor trivially returns just that one
  // position for it regardless of who else is online.
  const myPositionGroup = ATC_POSITION_GROUPS.find((g) => g.positions.includes(atcPosition));
  const mySlices = effectiveSlicesFor(atcPosition, onlineStations || []);
  const partialCoverage =
    myPositionGroup &&
    myPositionGroup.positions.length > 1 &&
    atcPosition === myPositionGroup.positions[0] &&
    mySlices.size < myPositionGroup.positions.length;

  useEffect(() => {
    if (myGroup !== 'tower') return;
    const prev = prevCrossingRef.current;
    const next = new Map();
    for (const strip of strips) {
      next.set(strip.callsign, strip.crossingStatus);
      if (strip.crossingStatus === 'requested' && prev.get(strip.callsign) !== 'requested') {
        audio.playCoordChime();
      }
    }
    prevCrossingRef.current = next;
  }, [strips, myGroup, audio]);

  useEffect(() => {
    if (myGroup !== 'approach') return;
    const prevKeys = prevBaylistKeysRef.current;
    const nextKeys = new Set();
    for (const entry of baylist) {
      const key = `${entry.sender}|${entry.receiver}|${entry.callsign}|${entry.time}`;
      nextKeys.add(key);
      if (!prevKeys.has(key)) audio.playCoordPing();
    }
    prevBaylistKeysRef.current = nextKeys;
  }, [baylist, myGroup, audio]);

  // Emergency alert - fires once per strip the moment it's FLAGGED emergency
  // (not repeatedly while it stays one), same "new since last snapshot"
  // pattern as the two effects above. Not role-gated: an emergency is
  // relevant regardless of which position is currently selected.
  useEffect(() => {
    const prev = prevEmergencyRef.current;
    const next = new Set();
    for (const strip of strips) {
      if (!strip.emergency) continue;
      next.add(strip.callsign);
      if (!prev.has(strip.callsign)) audio.playEmergencyAlert();
    }
    prevEmergencyRef.current = next;
  }, [strips, audio]);

  // Transfer-Ping: this tool can't resolve "assumed/transferred specifically
  // to MY station" with any confidence (no reliable own-station identity -
  // see #CONN limitation throughout this codebase/README), so the closest
  // honest, implementable signal for "a flight is being handed toward me" is
  // a strip newly appearing in the (shared, not role-filtered) Inbound list -
  // the same approximation the UI's own blue "inbound, not yet assumed"
  // strip accent already relies on.
  useEffect(() => {
    const prev = prevInboundRef.current;
    const next = new Set();
    for (const strip of strips) {
      if (strip.arrival !== airport().icao) continue;
      next.add(strip.callsign);
      if (!prev.has(strip.callsign)) audio.playTransferPing();
    }
    prevInboundRef.current = next;
  }, [strips, audio]);

  // "Wiederholen bis quittiert" (settings menu): the tones above only fire on
  // the event itself; while the matching entry of utils/pendingAlerts.js stays
  // true they are replayed every N seconds. Acknowledgements of emergencies
  // that are no longer flagged are forgotten.
  const pending = useMemo(
    () => pendingAlerts({ strips, baylist, myGroup, ackedEmergencies }),
    [strips, baylist, myGroup, ackedEmergencies]
  );
  useRepeatWhile(pending.emergency, sound.repeatEmergency, audio.playEmergencyAlert);
  useRepeatWhile(pending.crossing, sound.repeatCrossing, audio.playCoordChime);
  useRepeatWhile(pending.baylist, sound.repeatBaylist, audio.playCoordPing);
  useEffect(() => {
    setAckedEmergencies((prev) => pruneAcks(prev, strips));
  }, [strips]);
  const unackedEmergencies = strips
    .filter((s) => s.emergency && !ackedEmergencies.has(s.callsign))
    .map((s) => s.callsign);

  // Which board columns this seat works on: the settings' choice, 'auto' =
  // by seat and by who else is staffed (top-down, utils/boardColumns.js);
  // a column holding an emergency is always shown.
  const columns = useMemo(
    () =>
      visibleColumns({
        setting: viewSettings.columns,
        position: atcPosition,
        online: onlineStations || [],
        strips,
        windowMin,
      }),
    [viewSettings.columns, atcPosition, onlineStations, strips, windowMin]
  );

  // Gate on outbound strips and the default sort of both columns: an explicit
  // choice in the menu, 'auto' = by seat and neighbour stations (utils/seatView.js).
  const seatView = useMemo(
    () =>
      resolveSeatView({
        gateSetting: viewSettings.gateOnOutbound,
        inboundSortSetting: boardSettings.inboundSort,
        outboundSortSetting: boardSettings.outboundSort,
        position: atcPosition,
        online: onlineStations || [],
      }),
    [viewSettings.gateOnOutbound, boardSettings.inboundSort, boardSettings.outboundSort, atcPosition, onlineStations]
  );

  // Wind components of the latest METAR for the header and - tailwind on runway
  // 18 at its limit - for the SID suggestion (utils/windComponents.js).
  const wind = useMemo(() => windReport(lvpStatus.metar, runwayConfig), [lvpStatus.metar, runwayConfig]);
  const avoidRwy18 = Boolean(wind?.avoidRwy18);

  // This device's own numbers for the top of the screen go to the connector
  // (utils/displayReport.js, read at GET /api/displays): once the page has
  // settled after connecting, and again when the size or orientation changes.
  const { reportDisplay } = actions;
  useEffect(() => {
    if (!socketConnected) return undefined;
    let timer = setTimeout(() => reportDisplay(displayReport()), 1500);
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reportDisplay(displayReport()), 800);
    };
    window.addEventListener('resize', again);
    window.addEventListener('orientationchange', again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', again);
      window.removeEventListener('orientationchange', again);
    };
  }, [socketConnected, reportDisplay]);

  // The settings profile linked in the Team tab follows every change to the connector PC
  // (settings/profileSync.js) - nothing happens while no name is linked.
  const { saveProfile } = actions;
  useEffect(() => startAutosave(saveProfile), [saveProfile]);

  return (
    // Safe-Area-Inset auf der äußersten Wrapper-Ebene statt nur am Header:
    // Standalone-Home-Screen-WebApp hat keine Safari-Adressleiste mehr, und
    // apple-mobile-web-app-status-bar-style=black-translucent (index.html)
    // lässt Inhalte bewusst UNTER der iOS-Statusleiste zeichnen. Oben gilt
    // --top-inset (styles/index.css): env(safe-area-inset-top) ODER der
    // Mindestabstand - auf dem iPad lag die Kopfzeile trotz env() teilweise
    // unter Uhrzeit und Akku. Inline `style` statt Tailwind-Arbitrary-Value-
    // Klassen, damit es über jeden Zweifel an JIT-Klassengenerierung erhaben
    // direkt als CSS ankommt. h-screen/w-screen (Viewport-Einheiten) statt h-full
    // (%), damit die Größe nicht von einer intakten 100%-Höhenkette über
    // html/body/#root abhängt. NICHT `fixed inset-0`: das war am 19.10. kurz
    // drin und ließ die Titelleiste auf dem iPad noch weiter unter die
    // Statusleiste rutschen - zurückgenommen.
    <div
      data-app-root
      className="flex h-screen w-screen flex-col overflow-hidden bg-radar-bg"
      style={{
        paddingTop: 'var(--top-inset)',
        paddingBottom: 'max(0px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0px, env(safe-area-inset-left))',
        paddingRight: 'max(0px, env(safe-area-inset-right))',
      }}
    >
      <AppHeader
        isMenuExpanded={isMenuExpanded}
        toggleMenuExpanded={toggleMenuExpanded}
        socketConnected={socketConnected}
        auroraConnected={auroraConnected}
        atcPosition={atcPosition}
        setAtcPosition={setAtcPosition}
        onlineStations={onlineStations}
        actions={actions}
        visibleStations={visibleStations}
        updateVisibleStations={updateVisibleStations}
        neighborAtc={visibleNeighborAtc}
        partialCoverage={partialCoverage}
        mySlices={mySlices}
        runwayConfig={runwayConfig}
        audio={audio}
        theme={theme}
        showFallback={showFallback}
        setShowFallback={setShowFallback}
        stripCount={strips.length}
        atisSuggestion={atisSuggestion}
        atisInfo={atisInfo}
        metar={lvpStatus.metar}
        windReport={wind}
        onOpenSettings={() => openSettings('view')}
      />

      {sound.repeatEmergency > 0 && <EmergencyBanner callsigns={unackedEmergencies} onAck={ackEmergency} />}

      {lvpStatus.active && (
        <div className="flex items-center gap-3 border-b border-yellow-600 bg-yellow-950/60 px-6 py-2">
          <span className="animate-pulse font-mono text-xs font-bold tracking-widest text-yellow-400">
            LVO
          </span>
          <span className="font-mono text-xs font-bold text-yellow-200">{t('Apply Low Visibility Operations')}</span>
          <span className="font-mono text-xs text-yellow-200">
            {lvpStatus.metar || t('BKN/OVC001, RVR 600 m or less, VV/// or CAT II-III reported - VIS approach blocked.')}
          </span>
        </div>
      )}

      <AirportBanner onChoose={() => openSettings('airport')} />

      <main className="flex-1 overflow-y-auto p-4">
        {/* Settings "Größe": zooms the strips area as a whole (header and
            fixed banners stay as they are). */}
        <div style={{ zoom: SIZE_ZOOM[viewSettings.size] }}>
          <InboundOutboundBoard
            strips={strips}
            waypoints={waypoints}
            atcPosition={atcPosition}
            onlineStations={onlineStations}
            runwayConfig={runwayConfig}
            sidTable={sidTable}
            lvpActive={lvpStatus.active}
            baylist={baylist}
            standbyQueue={standbyQueue}
            whazzupPilots={whazzupPilots}
            airlines={airlines}
            qdmPair={qdmPair}
            onQdmToggle={handleQdmToggle}
            order={order}
            actions={actions}
            visibleStations={visibleStations}
            neighborAtc={visibleNeighborAtc}
            ownCallsign={ownCallsign}
            visible={columns}
            sorts={{ inbound: seatView.inboundSort, outbound: seatView.outboundSort }}
            showGate={seatView.gate}
            avoidRwy18={avoidRwy18}
          />

          <div className="mt-6">
            <StandbyQueuePanel strips={strips} standbyQueue={standbyQueue} onRemove={actions.standbyRemove} />
          </div>

          {showFallback && (
            <div className="mt-6">
              <GlobalFallbackList
                strips={strips}
                waypoints={waypoints}
                atcPosition={atcPosition}
                onlineStations={onlineStations}
                runwayConfig={runwayConfig}
                sidTable={sidTable}
                lvpActive={lvpStatus.active}
                baylist={baylist}
                standbyQueue={standbyQueue}
                whazzupPilots={whazzupPilots}
                airlines={airlines}
                qdmPair={qdmPair}
                onQdmToggle={handleQdmToggle}
                actions={actions}
                visibleStations={visibleStations}
                neighborAtc={visibleNeighborAtc}
                ownCallsign={ownCallsign}
                showGate={seatView.gate}
                avoidRwy18={avoidRwy18}
              />
            </div>
          )}
        </div>
      </main>
      <QdmBanner result={qdmResult} onReset={() => setQdmPair([])} />
      <ErrorToast error={lastError} />
      {settingsOpen && (
        <SettingsMenu
          start={settingsStart}
          onClose={() => setSettingsOpen(false)}
          audio={audio}
          diag={diag}
          strips={strips}
          atcPosition={atcPosition}
          columns={columns}
          seatView={seatView}
          windowMin={windowMin}
          actions={actions}
        />
      )}
      {dim !== 'off' && (
        <div className="pointer-events-none fixed inset-0 z-[100] bg-black" style={{ opacity: DIM_OPACITY[dim] }} aria-hidden="true" />
      )}
    </div>
  );
}

// Handoff actions in particular can be legitimately refused by Aurora (e.g.
// aircraft already assumed elsewhere) - surface that instead of a silent tap.
// Long enough to read an Aurora error text (4 s was not), and a tap closes it.
const ERROR_TOAST_MS = 12000;
function ErrorToast({ error }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!error) return undefined;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), ERROR_TOAST_MS);
    return () => clearTimeout(timer);
  }, [error]);

  if (!error || !visible) return null;

  return (
    <div
      role="alert"
      onClick={() => setVisible(false)}
      title={t('Tap to close')}
      className="fixed bottom-4 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 cursor-pointer break-words rounded-none border border-red-800 bg-red-950 px-4 py-2 font-mono text-sm text-red-200 shadow-none"
    >
      {error.callsign ? `${error.callsign}: ` : ''}
      {error.message}
    </div>
  );
}
