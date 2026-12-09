// Runs automatically before `npm run dev` (see package.json's "predev").
//
// backend/public/ and backend/assets/ are build-only artifacts (see
// scripts/stage-release-assets.js at the project root) that persist on disk after `npm run build:exe`
// until something removes them - config.js and server.js both treat their
// mere PRESENCE as "this is a packaged/staged build", so leaving them
// around would silently make normal dev mode pick up a stale, build-time
// snapshot of the frontend and the data files instead of the live ones
// and the Vite dev server, with no indication why. Dev mode should always
// reflect current source, so this clears them first every time.
const fs = require('node:fs');
const path = require('node:path');

for (const dir of ['public', 'assets']) {
  fs.rmSync(path.join(__dirname, '..', dir), { recursive: true, force: true });
}
