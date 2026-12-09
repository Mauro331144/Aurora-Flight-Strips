// The per-device settings (menu "Einstellungen"): ONE declarative schema that
// is defaults, validation and the option lists of the menu at once. Whatever
// comes out of localStorage or an imported profile goes through sanitize() -
// a wrong type, an unknown value or a missing key silently falls back to the
// default instead of reaching a component.
import { TEXT_MACROS } from '../constants/textMacros.js';

const bool = (def) => ({ def, parse: (v) => (typeof v === 'boolean' ? v : def) });

// Fixed set of allowed values (strings or numbers - compared by value).
const oneOf = (options, def) => ({
  def,
  options,
  parse: (v) => (options.includes(v) ? v : typeof def === 'number' && options.includes(Number(v)) ? Number(v) : def),
});

const range = (min, max, def) => ({
  def,
  min,
  max,
  parse: (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  },
});

// A de-duplicated list; `item` cleans one entry (returns null to drop it).
const list = (def, max, item) => ({
  def,
  max,
  item,
  parse: (v) => {
    if (!Array.isArray(v)) return def;
    const out = [];
    for (const x of v) {
      const clean = item(x);
      if (clean && !out.includes(clean)) out.push(clean);
      if (out.length >= max) break;
    }
    return out;
  },
});

// Speed presets feed SpeedPicker, which only takes exactly 3 digits <= 480.
// The cleaners are also what the menu's list editors run typed text through.
export const speedItem = (x) => {
  const digits = String(x ?? '').replace(/\D/g, '').slice(0, 3);
  return digits && Number(digits) <= 480 ? digits.padStart(3, '0') : null;
};
export const textItem = (x) => String(x ?? '').replace(/[;\r\n]/g, ' ').trim().slice(0, 120) || null;
export const waypointItem = (x) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || null;
export const procedureItem = (x) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) || null;

export const SCHEMA = {
  view: {
    // interface language (i18n/index.js reads it from localStorage at the page load; a change reloads the page)
    language: oneOf(['en', 'de'], 'en'),
    columns: oneOf(['auto', 'both', 'inbound', 'outbound'], 'auto'),
    layout: oneOf(['auto', 'side', 'stacked', 'tabs'], 'auto'),
    size: oneOf(['compact', 'normal', 'large'], 'normal'),
    autoCollapse: bool(false),
    onlyMine: bool(false),
    // 'auto' = by seat (utils/seatView.js): shown where the seat covers Apron
    gateOnOutbound: oneOf(['auto', 'on', 'off'], 'auto'),
    // Minimum space above the header, for the iPad home-screen app (utils/safeArea.js)
    topInset: oneOf(['auto', 0, 24, 32, 40, 44, 48, 56, 64, 80, 96], 'auto'),
  },
  board: {
    inboundWindowMin: oneOf([15, 30, 45, 60], 30),
    radiusNm: oneOf([50, 100, 200], 200),
    // 'auto' = by seat (utils/seatView.js)
    inboundSort: oneOf(['auto', 'callsign', 'eto', 'runway'], 'auto'),
    // No sort by apron area/stand on purpose: every Apron seat sees every aircraft.
    outboundSort: oneOf(['auto', 'eobt', 'callsign', 'runway'], 'auto'),
  },
  header: {
    atis: bool(true),
    wind: bool(true),
    // head/cross/tailwind per runway (utils/windComponents.js) - the runway-18 tailwind warning stays on regardless
    windComponents: bool(true),
    qnh: bool(true),
    metarTime: bool(true),
    utc: bool(true),
    flightCount: bool(true),
    qnhUnit: oneOf(['hpa', 'inhg'], 'hpa'),
  },
  colors: {
    contrast: oneOf(['normal', 'high'], 'normal'),
    palette: oneOf(['standard', 'colorblind'], 'standard'),
    dim: oneOf(['off', 'light', 'strong'], 'off'),
  },
  quick: {
    speedPresets: list(['300', '280', '250', '220', '200', '180', '170'], 12, speedItem),
    macros: list(TEXT_MACROS, 30, textItem),
    favoriteWaypoints: list([], 24, waypointItem),
    favoriteProcedures: list([], 24, procedureItem),
  },
  warnings: {
    squawkPush: bool(true),
    squawkTaxi: bool(true),
    squawkLineup: bool(true),
    squawkTakeoff: bool(true),
    confirmTakeoff: bool(true),
    confirmApproach: bool(true),
  },
  sound: {
    volume: range(0, 200, 100),
    categories: {
      emergency: bool(true),
      coord: bool(true),
      transfer: bool(true),
    },
    emergencySound: oneOf(['alarm', 'chime', 'ping', 'ding', 'beep'], 'alarm'),
    crossingSound: oneOf(['alarm', 'chime', 'ping', 'ding', 'beep'], 'chime'),
    baylistSound: oneOf(['alarm', 'chime', 'ping', 'ding', 'beep'], 'ping'),
    transferSound: oneOf(['alarm', 'chime', 'ping', 'ding', 'beep'], 'ding'),
    // seconds between repeats while unacknowledged, 0 = play once
    repeatEmergency: oneOf([0, 10, 20, 30], 0),
    repeatCrossing: oneOf([0, 10, 20, 30], 0),
    repeatBaylist: oneOf([0, 10, 20, 30], 0),
  },
  interaction: {
    leftHanded: bool(false),
    reorderButtons: bool(true),
  },
};

const isLeaf = (node) => typeof node.parse === 'function';

function build(schema, raw) {
  const out = {};
  for (const [key, node] of Object.entries(schema)) {
    const value = raw && typeof raw === 'object' ? raw[key] : undefined;
    out[key] = isLeaf(node) ? node.parse(value) : build(node, value);
  }
  return out;
}

// Always a complete, valid settings object.
export const sanitize = (raw) => build(SCHEMA, raw);
export const DEFAULT_SETTINGS = sanitize({});

// The defaults of one top-level section ("view", "sound", ...).
export const sectionDefaults = (section) => DEFAULT_SETTINGS[section];

// Profile file for another iPad: only the settings, nothing device-specific
// (ATC position and light/dark stay with the device).
export const PROFILE_TAG = 'aurora-connector-profile';
export const exportProfile = (settings) => JSON.stringify({ [PROFILE_TAG]: 1, settings }, null, 2);

// Accepts the exported file or a bare settings object; returns the sanitized
// settings or null if the text is no usable JSON object.
export function parseProfile(text) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return sanitize(data[PROFILE_TAG] ? data.settings : data);
  } catch {
    return null;
  }
}
