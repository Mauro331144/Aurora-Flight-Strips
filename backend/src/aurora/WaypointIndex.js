// Aurora's protocol has no "list all navaids/fixes" command, so waypoint suggestions
// are built live from what actually shows up in traffic: filed routes (Flight Plan
// Record field 14) and route-fix ETO lists (#TRPATHL). This is necessarily a partial
// set - only fixes that appear in currently active flight plans - not a full navdata
// database, but it satisfies "dynamically pulled from Aurora data".
const SPEED_LEVEL_TOKEN = /^[NM]\d{3,4}[FMA]\d{3,4}$/i;
const VALID_TOKEN = /^[A-Z0-9]{2,6}$/;

class WaypointIndex {
  constructor() {
    this.set = new Set();
  }

  ingestToken(token) {
    if (!token) return;
    const clean = String(token).trim().toUpperCase();
    if (!clean || clean === 'DCT') return;
    if (VALID_TOKEN.test(clean)) this.set.add(clean);
  }

  // Tokenizes an ICAO route string, e.g. "GALMA UN601 KONAN DCT 5030N050W N514A UL9 SUPUR"
  ingestRoute(routeString) {
    if (!routeString) return;
    routeString.split(/\s+/).forEach((tok) => {
      if (SPEED_LEVEL_TOKEN.test(tok)) return;
      this.ingestToken(tok);
    });
  }

  // #TRPATHL / #TRPATHA response fields alternate FIX, ETO, FIX, ETO, ...
  ingestPath(pathFields) {
    if (!pathFields) return;
    for (let i = 0; i < pathFields.length; i += 2) {
      this.ingestToken(pathFields[i]);
    }
  }

  list() {
    return Array.from(this.set).sort();
  }
}

module.exports = WaypointIndex;
