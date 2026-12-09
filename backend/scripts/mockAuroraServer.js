#!/usr/bin/env node
// Minimal simulator of Aurora's 3rd Party TCP protocol for local development -
// lets you run the full backend -> Socket.io -> iPad-UI chain without Aurora
// actually running. NOT a complete protocol implementation, only the commands
// this connector uses. Point AURORA_PORT at this server's port to use it.
const net = require('net');

const PORT = parseInt(process.env.AURORA_MOCK_PORT || '1130', 10);

// Traffic Position Record field indices, per the protocol doc.
const POS = {
  ssrLabel: 7,
  waypointLabel: 8,
  altitudeLabel: 9,
  speedLabel: 10,
  assumedStation: 11,
  nextStation: 12,
  assignedGate: 20,
};

// Fake neighbor sectors for the Transfer popover: EDDF_APP is "pre-configured"
// (Aurora's own transfer list, #ATCT), the rest only show up via #ATC.
const NEIGHBOR_ATC = [
  { station: 'EDDF_APP', freq: '120.775', inTransferList: true },
  { station: 'EDDM_APP', freq: '121.750', inTransferList: false },
  { station: 'EDGG_CTR', freq: '128.950', inTransferList: false },
  { station: 'EHAA_CTR', freq: '125.750', inTransferList: false }, // not in the chart -> exercises the live decode
];

// Real Aurora sends #ATC/#ATCT frequencies in IVAO's FSD encoding (MHz minus
// 100, no dot: "EHAA_CTR:25750"), not as "125.750" - mirrored here so the mock
// can reproduce what the real thing does (see protocol.js's parseFrequency).
const toFsd = (mhz) => String(Math.round(parseFloat(mhz) * 1000) - 100000);

// #CONN's own connected-callsign response, for exercising auto ATC-position
// detection (App.jsx's guessAtcPositionFromCallsign) and the "assumed by me"
// gating (FlightStrip.jsx's isMine) against something other than the real
// Aurora connection. #TRAS below assumes traffic under this SAME callsign,
// not an arbitrary placeholder, so a locally-tapped ASSUME actually reaches
// the "mine" state.
const MOCK_OWN_CALLSIGN = process.env.AURORA_MOCK_OWN_CALLSIGN || 'EDDF_S_TWR';
// AURORA_MOCK_CONN_FAIL=2 - the first N #CONN requests get an error (the real one runs into the initial
// sync's queue): the connector must keep asking until it knows who "me" is.
let connFailures = parseInt(process.env.AURORA_MOCK_CONN_FAIL || '0', 10);

// Toggle with the "lvp" stdin command below - lets you exercise the frontend's
// LVP banner without needing a real low-visibility METAR to occur.
let lvpMode = process.env.AURORA_MOCK_LVP === '1';
const METAR_EMPTY_AFTER = parseInt(process.env.AURORA_MOCK_METAR_EMPTY_AFTER || '0', 10); // 0 = never
let metarRequests = 0;
// AURORA_MOCK_WIND=36016G26 - the METAR's wind group (ddfff or ddfffGff, knots)
// instead of 270/08: wind components per runway and the runway-18 tailwind
// limits (frontend utils/windComponents.js) need winds from other directions.
const MOCK_WIND = process.env.AURORA_MOCK_WIND || '27008';
// AURORA_MOCK_SKY="3000 BKN012" - the visibility and cloud groups instead of "9999 FEW030"
// (VMC/IMC in the header: frontend utils/metar.js visibilityCondition; "0800 OVC001" = LVO).
const MOCK_SKY = process.env.AURORA_MOCK_SKY || '9999 FEW030';
const METAR_NORMAL = `EDDF 131350Z ${MOCK_WIND}KT ${MOCK_SKY} 18/12 Q1015 NOSIG`;
const METAR_LVP = 'EDDF 131350Z 27003KT 0350 R25R/0350 FG VV002 08/08 Q1018 CAT III NOSIG';

// Mock Baylist (#BAY) entries - Aurora's native sector-coordination list.
// state is documented only as "0-3" with no meaning given; this mock (and the
// frontend consuming it) treats 0=offered/pending, 1=accepted, 2=rejected,
// 3=adjusted, as a working assumption - see README known limitations.
// AURORA_MOCK_BAYLIST_EMPTY=1 starts it empty, which real Aurora's default
// state is - see the #BAY handler for how an empty bay is answered.
const baylist =
  process.env.AURORA_MOCK_BAYLIST_EMPTY === '1'
    ? []
    : [
        { sender: 'EDDF_TWR', receiver: 'EDDF_APP', callsign: 'DLH2WW', text1: 'REQ DIRECT DEBHI', text2: '', time: '1330', state: '0' },
      ];

// Path ETOs are computed relative to whenever this mock actually starts,
// rather than hardcoded clock times - otherwise the frontend's inbound
// 30-minute filter would only behave correctly at whatever moment these
// constants happened to be written, and look broken the rest of the time.
function etoIn(minutesFromNow) {
  const d = new Date(Date.now() + minutesFromNow * 60000);
  return `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

const flights = new Map();

// TRPOS altitude is plain feet and speed knots, lat/lon signed decimal degrees -
// as real Aurora sends them (seen live: "#TRPOS;DLH447;340;-1;362;0;50.047797;
// 8.564934;2000;..." for an aircraft parked at EDDF). The label fields 9/10 are
// the assigned FL / speed, a different thing. AURORA_MOCK_LIVE=1 lets the
// airborne flights descend 50 ft per second (see the #TRPOS handler), to watch
// how fast a changing altitude reaches the strips.
const MOCK_LIVE = process.env.AURORA_MOCK_LIVE === '1';
const MOCK_T0 = Date.now();

// AURORA_MOCK_LATE_PLAN=DLH777:8 (":err" appended = Aurora answers with an
// error instead of an empty record) - that flight's #FP stays unusable for the
// first N seconds, like a pilot who connects first and files the plan
// afterwards. Real Aurora's answer for a callsign without a plan is not known.
const [LATE_CALLSIGN, LATE_SECONDS, LATE_MODE] = (process.env.AURORA_MOCK_LATE_PLAN || '').split(':');

// EDDF departure, first route token "MARUN8M" - the pilot filed the
// *complete* SID designator instead of just the entry waypoint, exercising
// eddfProcedures.resolveKnownWaypointStem's "MARUN8M" -> "MARUN" stem
// recovery so the SID auto-suggest path still finds it. ssrSet ('7000')
// deliberately differs from ssrLabel ('2601') here purely to verify the
// live-vs-assigned squawk UI actually renders two distinct values - not a
// claim about what ssrSet really means on real Aurora, see
// SquawkButton.jsx's caveat comment. Fields 7/8 are flight rules THEN type
// of flight, as real Aurora sends them (see protocol.js's FLIGHT_PLAN_FIELDS):
// rules 'Y' (IFR, cancellable) exercises the VFR/IFR toggle + local "IFR
// CANC" timestamp, type 'S' (Scheduled) must never show up as the rule.
flights.set('DLH400', {
  fp: [
    'EDDF', 'KJFK', 'EDDM', '1200', 'A359', 'H', 'Y', 'S', 'FF', '350', '450', '0800', '0815',
    'MARUN8M UN601 KONAN DCT 5030N050W DCT ALLRY N514A UL9 SUPUR', 'RMK/MOCK FLIGHT',
  ],
  pos: [
    '270', '270', '13500', '290', '50.0379', '8.5622', '7000', '2601', 'KONAN', '350', '450',
    '', '', '0', '0', '0', '', '1', '', '0', '',
  ],
  path: ['MARUN', etoIn(10), 'KONAN', etoIn(25), 'ALLRY', etoIn(70), 'SUPUR', etoIn(115)],
});

// EDDF departure, earlier EOBT than DLH400 - exercises Outbound's default
// EOBT sort (should appear above DLH400 until someone drags it). voice '3'
// (text-only, no radio) exercises the /T primary-frequency instruction path
// - see TextMacroMenu.jsx/FlightStrip.jsx's isTextOnlyPilot.
flights.set('DLH222', {
  fp: [
    'EDDF', 'EDDL', 'EDDK', '1050', 'A20N', 'M', 'I', 'S', 'SDE2E3FGHIRY', '280', '420', '0035', '0030',
    'TOBAK DCT KOLIN', 'RMK/MOCK FLIGHT',
  ],
  pos: [
    '250', '250', '364', '0', '50.0500', '8.5000', '4421', '4421', '', '', '',
    '', '', '1', '0', '0', 'V123', '3', '', '0', '',
  ],
  path: ['TOBAK', etoIn(5), 'KOLIN', etoIn(15)],
});

// EDDF arrival, last waypoint DEBHI - exercises the STAR auto-suggest path.
// A388/wakeTurbulence J exercises the WTC badge and the 25R heavy
// restriction (should show 25R struck through/disabled in the RWY picker).
// Last-fix ETO ~20min out - inside the 30-minute inbound window, so it
// should actually appear on the board (not just the Global Fallback List).
flights.set('DLH2WW', {
  fp: [
    'EDDM', 'EDDF', 'EDDL', '1300', 'A388', 'J', 'I', 'S', 'SDE2E3FGHIRWY', '280', '420', '0100', '0055',
    'RIDAR UN850 DEBHI', 'RMK/MOCK FLIGHT',
  ],
  pos: [
    '290', '290', '9000', '250', '50.1500', '8.9000', '1', '2603', 'DEBHI', '180', '280',
    '', '', '0', '0', '0', '', '1', '', '0', '',
  ],
  path: ['RIDAR', etoIn(8), 'DEBHI', etoIn(20)],
});

// EDDF arrival, last-fix ETO ~90min out - deliberately OUTSIDE the 30-minute
// inbound window, so it should be hidden from the main Inbound column and
// only reachable via the "GLOBALE LISTE" (Global Fallback List) toggle.
flights.set('DLH999', {
  fp: [
    'LEMD', 'EDDF', 'EDDL', '1500', 'A321', 'M', 'I', 'S', 'SDE2E3FGHIRWY', '340', '440', '0230', '0210',
    'ETARU UN850 SPESA', 'RMK/MOCK FLIGHT - AUSSERHALB 30MIN-FENSTER',
  ],
  pos: [
    '045', '045', '35000', '450', '48.0000', '5.0000', '1', '5511', 'SPESA', '340', '440',
    '', '', '0', '0', '0', '', '1', '', '0', '',
  ],
  path: ['ETARU', etoIn(75), 'SPESA', etoIn(90)],
});

// EDDF arrival, flight rules 'V' (VFR) - exercises the mandatory-VFR-
// reporting-points swap (Lima/November/Sierra/Romeo 1) in place of the
// STAR picker, and the automatic 25R lock (any VFR flight, regardless of
// type - see isRunway25RRestricted).
flights.set('DEABC', {
  fp: [
    'EDFZ', 'EDDF', '', '1130', 'C172', 'L', 'V', 'G', 'SX', '045', '110', '0040', '0035',
    'VFR DCT', 'RMK/MOCK FLIGHT VFR',
  ],
  pos: [
    '090', '090', '3500', '105', '50.0200', '8.4000', '1', '7000', '', '035', '105',
    '', '', '0', '0', '0', '', '1', '', '0', '',
  ],
  path: ['ROLIS', etoIn(12)],
});

flights.set('BAW16', {
  fp: [
    'EGLL', 'KJFK', 'KBOS', '1215', 'B77W', 'H', 'I', 'S', 'FF', '380', '470', '0900', '0730',
    'BPK DCT DVR DCT KONAN N514A DCT', 'RMK/MOCK FLIGHT',
  ],
  pos: [
    '280', '280', '38000', '480', '51.4700', '-0.4543', '1', '2602', 'DVR', '380', '470',
    '', '', '0', '0', '0', '', '1', '', '0', '',
  ],
  path: ['DVR', etoIn(30), 'KONAN', etoIn(50)],
});

// A third EDDF departure, so the Outbound column has enough strips to
// exercise the "assumed by me" group order and its step/jump buttons.
flights.set('DLH500', {
  fp: [
    'EDDF', 'LFPG', 'EDDK', '1120', 'A21N', 'M', 'I', 'S', 'SDE2E3FGHIRY', '280', '420', '0035', '0030',
    'DCT TOBAK DCT KOLIN', 'RMK/MOCK FLIGHT',
  ],
  pos: [
    '250', '250', '364', '0', '50.0510', '8.5010', '4422', '4422', '', '', '',
    '', '', '1', '0', '0', 'V124', '1', '', '0', '',
  ],
  path: ['TOBAK', etoIn(7), 'KOLIN', etoIn(17)],
});

// EDDF arrival whose flight plan is not usable at first (AURORA_MOCK_LATE_PLAN,
// see above) - only exists when that knob names it, so the other test setups
// keep their strip count. Once the plan is there it is inside the 30 min window.
if (LATE_CALLSIGN) {
  flights.set(LATE_CALLSIGN, {
    fp: [
      'EDDM', 'EDDF', 'EDDL', '1500', 'A320', 'M', 'I', 'S', 'SDE2E3FGHIRWY', '330', '440', '0100', '0055',
      'RIDAR UN850 DEBHI', 'RMK/MOCK FLIGHT - FLUGPLAN SPAET',
    ],
    pos: [
      '290', '290', '12000', '250', '50.2000', '8.9000', '1234', '', '', '', '',
      '', '', '0', '0', '0', '', '1', '', '0', '',
    ],
    path: ['RIDAR', etoIn(6), 'DEBHI', etoIn(18)],
  });
}

// AURORA_MOCK_EXTRA=40 adds that many far-away overflights (none is EDDF
// traffic): the position sweep of a busy evening, which a handful of mock
// flights never reproduces (the sweep takes ~0.3s per strip).
for (let i = 1; i <= parseInt(process.env.AURORA_MOCK_EXTRA || '0', 10); i += 1) {
  flights.set(`OVF${String(i).padStart(3, '0')}`, {
    fp: ['LEMD', 'EDDL', 'EDDK', '1300', 'A320', 'M', 'I', 'S', 'SDE2E3FGHIRWY', '360', '440', '0200', '0150', 'DCT', 'RMK/MOCK OVERFLIGHT'],
    pos: [
      '045', '045', '36000', '450', (47 + (i % 10) * 0.4).toFixed(4), (4 + (i % 7)).toFixed(4), '1', '', '', '', '',
      '', '', '0', '0', '0', '', '1', '', '0', '',
    ],
    path: ['DCT', etoIn(100)],
  });
}

// AURORA_MOCK_DESTS=GCLP,ZZZZ adds one EDDF departure per code, for the destination
// decoder (a code the frontend's German table lacks / one nobody knows).
(process.env.AURORA_MOCK_DESTS || '').split(',').filter(Boolean).forEach((dest, i) => {
  flights.set(`DLH3${String(i).padStart(2, '0')}`, {
    fp: ['EDDF', dest, 'EDDK', '1100', 'A20N', 'M', 'I', 'S', 'SDE2E3FGHIRY', '280', '420', '0035', '0030', 'TOBAK DCT KOLIN', 'RMK/MOCK FLIGHT'],
    pos: ['250', '250', '364', '0', (50.05 + i * 0.001).toFixed(4), '8.5000', `44${22 + i}`, `44${22 + i}`, '', '', '', '', '', '1', '0', '0', '', '1', '', '0', ''],
    path: ['TOBAK', etoIn(5), 'KOLIN', etoIn(15)],
  });
});

// AURORA_MOCK_APPEAR=DLH888:20 - an EDDF arrival that only shows up in #TR
// that many seconds after the mock started (new traffic entering range).
const [APPEAR_CALLSIGN, APPEAR_SECONDS] = (process.env.AURORA_MOCK_APPEAR || '').split(':');
if (APPEAR_CALLSIGN) {
  flights.set(APPEAR_CALLSIGN, {
    fp: ['EDDM', 'EDDF', 'EDDL', '1500', 'A320', 'M', 'I', 'S', 'SDE2E3FGHIRWY', '330', '440', '0100', '0055', 'RIDAR UN850 DEBHI', 'RMK/MOCK FLIGHT - TAUCHT SPAET AUF'],
    pos: ['290', '290', '11000', '250', '50.2100', '8.9100', '1234', '', '', '', '', '', '', '0', '0', '0', '', '1', '', '0', ''],
    path: ['RIDAR', etoIn(6), 'DEBHI', etoIn(18)],
  });
}
const inRange = (callsign) => callsign !== APPEAR_CALLSIGN || Date.now() - MOCK_T0 >= Number(APPEAR_SECONDS) * 1000;

// AURORA_MOCK_PREASSUMED=DLH222,DLH400 starts those flights already assumed
// by this station - what a real session looks like after a connector restart
// (or when the controller assumed in Aurora itself): assumed, but the
// connector has never seen the moment it happened.
for (const callsign of (process.env.AURORA_MOCK_PREASSUMED || '').split(',').filter(Boolean)) {
  const f = flights.get(callsign);
  if (f) f.pos[POS.assumedStation] = MOCK_OWN_CALLSIGN;
}

// AURORA_MOCK_AIRPORT=EDDM - the mock plays another airport: Frankfurt and that airport swap places in everything
// it says (flight plans, METAR, stations, the own callsign), so a test of a second airport needs no second
// fixture. Unset = Frankfurt, nothing changes.
const MOCK_AIRPORT = (process.env.AURORA_MOCK_AIRPORT || 'EDDF').toUpperCase();
const swapAirports =
  MOCK_AIRPORT === 'EDDF' ? (text) => text : (text) => text.replace(/EDDF|EDDM/g, (code) => (code === 'EDDF' ? MOCK_AIRPORT : 'EDDF'));

function respond(socket, fields) {
  socket.write(swapAirports(fields.join(';')) + '\r\n', 'ascii');
}

// AURORA_MOCK_HANDBACK=DLH222:35 - N seconds after start another controller
// (EDDF_TWR) hands that flight to this station: assumed by EDDF_TWR, next
// station = this station. An ASSUMPTION about how an offered hand-over looks in
// #TRPOS (the doc does not say) - the test that a strip let go of comes back.
const [HANDBACK_CALLSIGN, HANDBACK_SECONDS] = (process.env.AURORA_MOCK_HANDBACK || '').split(':');
if (HANDBACK_CALLSIGN) {
  setTimeout(() => {
    const f = flights.get(HANDBACK_CALLSIGN);
    if (!f) return;
    f.pos[POS.assumedStation] = 'EDDF_TWR';
    f.pos[POS.nextStation] = MOCK_OWN_CALLSIGN;
    console.log(`[mock-aurora] EDDF_TWR hands ${HANDBACK_CALLSIGN} to ${MOCK_OWN_CALLSIGN}`);
  }, Number(HANDBACK_SECONDS) * 1000);
}

// AURORA_MOCK_LANDED=DLH2WW:25 - N seconds after start that flight is on the ground
// and rolling out slowly (364 ft, 30 kt, on-ground flag set), its labels untouched:
// the test that a landed inbound's speed/altitude/waypoint labels clear themselves
// (server.js, strips/landedWatch.js). Combine with AURORA_MOCK_PREASSUMED=DLH2WW.
const [LANDED_CALLSIGN, LANDED_SECONDS] = (process.env.AURORA_MOCK_LANDED || '').split(':');
if (LANDED_CALLSIGN) {
  setTimeout(() => {
    const f = flights.get(LANDED_CALLSIGN);
    if (!f) return;
    f.pos[2] = '364';
    f.pos[3] = '30';
    f.pos[13] = '1';
    console.log(`[mock-aurora] ${LANDED_CALLSIGN} has landed (364 ft, 30 kt)`);
  }, Number(LANDED_SECONDS) * 1000);
}

// AURORA_MOCK_LABELS_NEED_ASSUME=1: #LBALT/#LBSPD/#LBWP on traffic this station has
// not assumed are refused - an ASSUMPTION about real Aurora (not confirmed), used
// to show that clearing labels AFTER a release fails and BEFORE it does not.
// AURORA_MOCK_RELEASE_ERR=DLH500: Aurora refuses #TRRE for that callsign.
const LABELS_NEED_ASSUME = process.env.AURORA_MOCK_LABELS_NEED_ASSUME === '1';
// AURORA_MOCK_GATE_ERR=1: #LBGTE is refused (the doc names no arguments for it, so a
// real Aurora may well do that). Another controller labelling a gate is simulated
// by a second TCP connection to this mock sending "#LBGTE;CALLSIGN;GATE".
const GATE_ERR = process.env.AURORA_MOCK_GATE_ERR === '1';
const RELEASE_ERR_CALLSIGN = process.env.AURORA_MOCK_RELEASE_ERR || '';
function refusedLabel(socket, cmd, cs) {
  const f = flights.get(cs);
  if (!LABELS_NEED_ASSUME || !f || f.pos[POS.assumedStation] === MOCK_OWN_CALLSIGN) return false;
  respond(socket, ['@ERR', cmd, cs, 'Traffic not assumed']);
  return true;
}

function randomOctalSquawk() {
  let code = '';
  for (let i = 0; i < 4; i += 1) code += Math.floor(Math.random() * 8);
  return code;
}

function handleLine(socket, line) {
  const parts = line.split(';');
  const cmd = parts[0];

  switch (cmd) {
    case '#TR':
      respond(socket, ['#TR', ...[...flights.keys()].filter(inRange)]);
      break;

    case '#FP': {
      const [, cs] = parts;
      const f = flights.get(cs);
      if (!f) return respond(socket, ['$', 'UNKNOWN_CALLSIGN', cs]);
      if (cs === LATE_CALLSIGN && Date.now() - MOCK_T0 < Number(LATE_SECONDS) * 1000) {
        if (LATE_MODE === 'err') return respond(socket, ['@ERR', '#FP', cs, 'No flight plan']);
        return respond(socket, ['#FP', cs, ...f.fp.map(() => '')]);
      }
      respond(socket, ['#FP', cs, ...f.fp]);
      break;
    }

    case '#TRPOS': {
      const [, cs] = parts;
      const f = flights.get(cs);
      if (!f) return respond(socket, ['$', 'UNKNOWN_CALLSIGN', cs]);
      const pos = f.pos.slice();
      if (MOCK_LIVE && pos[13] === '0') {
        const t = Math.floor((Date.now() - MOCK_T0) / 1000);
        pos[2] = String(Math.max(1000, Number(pos[2]) - 50 * t)); // altitude (ft)
        pos[3] = String(Number(pos[3]) + (t % 7)); // speed (kt)
      }
      respond(socket, ['#TRPOS', cs, ...pos]);
      break;
    }

    case '#TRPATHL':
    case '#TRPATHA': {
      const [, cs] = parts;
      const f = flights.get(cs);
      if (!f) return respond(socket, ['$', 'UNKNOWN_CALLSIGN', cs]);
      respond(socket, ['#TRPATHL', cs, ...f.path]);
      break;
    }

    case '#LBALT': {
      const [, cs, value] = parts;
      if (refusedLabel(socket, cmd, cs)) break;
      const f = flights.get(cs);
      if (f) f.pos[POS.altitudeLabel] = value;
      respond(socket, ['#LBALT', cs, value]);
      break;
    }

    case '#LBSPD': {
      const [, cs, value] = parts;
      if (refusedLabel(socket, cmd, cs)) break;
      const f = flights.get(cs);
      if (f) f.pos[POS.speedLabel] = value;
      respond(socket, ['#LBSPD', cs, value]);
      break;
    }

    case '#LBWP': {
      const [, cs, value] = parts;
      if (refusedLabel(socket, cmd, cs)) break;
      const f = flights.get(cs);
      if (f) f.pos[POS.waypointLabel] = value;
      respond(socket, ['#LBWP', cs, value]);
      break;
    }

    case '#LBGTE': {
      const [, cs, value = ''] = parts;
      if (GATE_ERR) return respond(socket, ['@ERR', cmd, cs, 'Gate not accepted']);
      const f = flights.get(cs);
      if (f) f.pos[POS.assignedGate] = value;
      respond(socket, ['#LBGTE', cs, value]);
      break;
    }

    case '#TRSQK': {
      const [, cs] = parts;
      const f = flights.get(cs);
      const sqk = randomOctalSquawk();
      if (f) f.pos[POS.ssrLabel] = sqk;
      respond(socket, ['#TRSQK', cs, sqk]);
      break;
    }

    case '#TRAS': {
      const [, cs] = parts;
      const f = flights.get(cs);
      if (f) f.pos[POS.assumedStation] = MOCK_OWN_CALLSIGN;
      respond(socket, ['#TRAS', cs]);
      break;
    }

    case '#CONN':
      if (connFailures > 0) {
        connFailures -= 1;
        respond(socket, ['@ERR', '#CONN', 'mock: not now']);
        break;
      }
      respond(socket, ['#CONN', MOCK_OWN_CALLSIGN]);
      break;

    case '#TRRE': {
      const [, cs] = parts;
      if (cs === RELEASE_ERR_CALLSIGN) return respond(socket, ['@ERR', '#TRRE', cs, 'Not allowed']);
      const f = flights.get(cs);
      if (f) f.pos[POS.assumedStation] = '';
      respond(socket, ['#TRRE', cs]);
      break;
    }

    case '#TRTR': {
      const [, cs, station] = parts;
      const f = flights.get(cs);
      if (f) {
        f.pos[POS.assumedStation] = '';
        f.pos[POS.nextStation] = station;
      }
      respond(socket, ['#TRTR', cs, station]);
      break;
    }

    case '#ZSTR':
    case '#ZTR': {
      const [, cs] = parts;
      // Real Aurora would re-center its own radar display here - nothing to
      // simulate server-side, just acknowledge.
      respond(socket, ['#ZTR', cs]);
      break;
    }

    case '#MSGPM': {
      const [, cs, ...textParts] = parts;
      console.log(`[mock-aurora] PM to ${cs}: ${textParts.join(';')}`);
      respond(socket, ['#MSGPM', cs, ...textParts]);
      break;
    }

    case '#ATC':
      respond(socket, ['#ATC', ...NEIGHBOR_ATC.map((s) => `${s.station}:${toFsd(s.freq)}`)]);
      break;

    case '#ATCT':
      respond(
        socket,
        ['#ATCT', ...NEIGHBOR_ATC.filter((s) => s.inTransferList).map((s) => `${s.station}:${toFsd(s.freq)}`)]
      );
      break;

    case '#METAR':
      // "#METAR;Metardata" per the doc - the text right after the code, no ICAO field.
      // Real Aurora answers with an empty one right after it restarts - the
      // AURORA_MOCK_METAR_EMPTY_AFTER knob reproduces that from request N+1 on.
      metarRequests += 1;
      respond(socket, [
        '#METAR',
        METAR_EMPTY_AFTER && metarRequests > METAR_EMPTY_AFTER ? '' : lvpMode ? METAR_LVP : METAR_NORMAL,
      ]);
      break;

    case '#BAY':
      // Real Aurora answers an EMPTY bay with "@BAY;No data in bay" (an "@"
      // line, confirmed with a raw probe of the live server) - not with the
      // doc's "#BAY;Baylist".
      if (baylist.length === 0) {
        respond(socket, ['@BAY', 'No data in bay']);
        break;
      }
      respond(
        socket,
        ['#BAY', ...baylist.map((b) => [b.sender, b.receiver, b.callsign, b.text1, b.text2, b.time, b.state].join('|'))]
      );
      break;

    case '#MSGFR': {
      const [, cs, ...textParts] = parts;
      console.log(`[mock-aurora] primary-frequency msg for ${cs}: ${textParts.join(';')}`);
      respond(socket, ['#MSGFR', cs, ...textParts]);
      break;
    }

    default:
      respond(socket, ['$', 'UNKNOWN_COMMAND', cmd]);
  }
}

const server = net.createServer((socket) => {
  console.log('[mock-aurora] client connected');
  let buffer = '';
  socket.setEncoding('ascii');

  socket.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const raw = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (raw.length) handleLine(socket, raw);
    }
  });

  socket.on('close', () => console.log('[mock-aurora] client disconnected'));
  socket.on('error', () => {});
});

server.listen(PORT, () => {
  console.log(`[mock-aurora] listening on 127.0.0.1:${PORT}`);
  console.log('[mock-aurora] point backend/.env AURORA_PORT at this port to use it');
  console.log('[mock-aurora] type "lvp" + Enter to toggle a low-visibility METAR for testing');
});

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  if (chunk.trim().toLowerCase() === 'lvp') {
    lvpMode = !lvpMode;
    console.log(`[mock-aurora] LVP METAR ${lvpMode ? 'ON' : 'off'}: ${lvpMode ? METAR_LVP : METAR_NORMAL}`);
  }
});
