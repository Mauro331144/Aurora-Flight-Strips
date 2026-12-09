// Step of `npm run build:exe` and of the relay image (see root package.json, Dockerfile).
//
// pkg can only embed assets that live inside the package root it builds from (backend/) - the Vite build
// (frontend/dist/), the JSON data lists and the airport profiles all live outside that tree, so this copies
// fresh snapshots into backend/public/ and backend/assets/ right before packaging. server.js/config.js pick
// these up automatically via existsSync (absent in a normal dev checkout, present only here).
//
// Regenerated on every build (removed and re-copied, not merged), so a
// stale file from a previous build can never silently survive into a new
// release.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND_DIST = path.join(ROOT, 'frontend', 'dist');
const BACKEND_PUBLIC = path.join(ROOT, 'backend', 'public');
const BACKEND_ASSETS = path.join(ROOT, 'backend', 'assets');

// The file names live in ONE place, backend/src/config.js - a new AIRAC cycle changes them there.
const config = require('../backend/src/config');
const DATA_FILES = [
  // ICAO designator -> radiotelephony callsign (npm run fetch:telephony).
  config.telephonyFile,
  // ICAO code -> city/country of all airports (npm run fetch:airports).
  config.airportsFile,
  // ICAO code -> position and runways of all airports, what the autofill of a new airport starts from
  // (npm run fetch:runways).
  config.runwaysFile,
];

function stageFrontend() {
  if (!fs.existsSync(FRONTEND_DIST)) {
    throw new Error(
      `frontend/dist nicht gefunden (${FRONTEND_DIST}) - "npm run build:frontend" muss vor diesem Schritt laufen.`
    );
  }
  fs.rmSync(BACKEND_PUBLIC, { recursive: true, force: true });
  fs.cpSync(FRONTEND_DIST, BACKEND_PUBLIC, { recursive: true });
  console.log(`[stage] Frontend-Build kopiert nach ${BACKEND_PUBLIC}`);
}

function stageCharts() {
  fs.rmSync(BACKEND_ASSETS, { recursive: true, force: true });
  fs.mkdirSync(BACKEND_ASSETS, { recursive: true });
  let copied = 0;
  for (const file of DATA_FILES) {
    const src = path.join(ROOT, file);
    if (!fs.existsSync(src)) {
      console.warn(`[stage] ${file} nicht im Projekt-Root gefunden - übersprungen (Release läuft ohne diese Daten).`);
      continue;
    }
    fs.copyFileSync(src, path.join(BACKEND_ASSETS, file));
    copied += 1;
  }
  console.log(`[stage] ${copied}/${DATA_FILES.length} Datendateien (Funkrufzeichen-Tabelle, Flughafenliste, Pistenliste) kopiert nach ${BACKEND_ASSETS}`);

  // the shipped airport profiles (airports/*.json) - config.js finds them here when the project root is not there
  fs.cpSync(path.join(ROOT, 'airports'), path.join(BACKEND_ASSETS, 'airports'), { recursive: true });
  console.log(`[stage] Flughafenprofile kopiert nach ${path.join(BACKEND_ASSETS, 'airports')}`);
}

stageFrontend();
stageCharts();
