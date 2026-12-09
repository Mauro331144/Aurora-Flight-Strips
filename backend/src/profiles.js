const fs = require('node:fs');

// The iPads' settings profiles, kept ON THE PC next to the exe (config.profilesFile):
// a device's settings live in its own browser storage and are gone when the web app
// is removed from the Home Screen or the address changes (IP/port = a new origin).
// The frontend (settings/profileSync.js, Team tab) saves under a profile name -
// automatically after every change - and loads a profile back on a fresh install.
// The settings are the frontend's own (sanitized there again on load); this only
// stores them. Trusted LAN: any client may save, but the input is bounded.
const MAX_PROFILES = 50;
const MAX_BYTES = 100 * 1024;

const cleanName = (name) =>
  String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);

function createProfileStore(file) {
  let profiles = [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(data.profiles)) {
      profiles = data.profiles.filter((p) => p && typeof p.name === 'string' && p.settings && typeof p.settings === 'object');
    }
  } catch {
    // no file yet (or unreadable): start empty - the next save writes a fresh one
  }

  // Temp file + rename: a crash in the middle never leaves a half-written store.
  function persist() {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, profiles }, null, 1));
    fs.renameSync(tmp, file);
  }

  return {
    list: () =>
      profiles
        .map(({ name, savedAt }) => ({ name, savedAt }))
        .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))),

    get(name) {
      const p = profiles.find((x) => x.name === cleanName(name));
      return p ? { ok: true, name: p.name, savedAt: p.savedAt, settings: p.settings } : { ok: false, error: 'Profile not found' };
    },

    save(name, settings) {
      const clean = cleanName(name);
      if (!clean) return { ok: false, error: 'Profile name missing' };
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return { ok: false, error: 'Settings missing' };
      if (JSON.stringify(settings).length > MAX_BYTES) return { ok: false, error: 'Settings too large' };
      const index = profiles.findIndex((p) => p.name === clean);
      if (index < 0 && profiles.length >= MAX_PROFILES) return { ok: false, error: 'Too many profiles' };
      const entry = { name: clean, savedAt: new Date().toISOString(), settings };
      const before = profiles.slice();
      if (index < 0) profiles.push(entry);
      else profiles[index] = entry;
      try {
        persist();
      } catch (err) {
        profiles = before;
        return { ok: false, error: `File not writable: ${err.message}` };
      }
      return { ok: true, name: clean, savedAt: entry.savedAt };
    },
  };
}

module.exports = { createProfileStore };

// `node src/profiles.js` - saving, loading, overwriting, restart, bounds.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-profiles-'));
  const file = path.join(dir, 'profiles.json');
  try {
    let store = createProfileStore(file);
    assert.deepEqual(store.list(), [], 'nothing yet');
    assert.equal(store.get('Pat').ok, false);

    const first = store.save('  Pat   iPad ', { view: { topInset: 48 } });
    assert.deepEqual([first.ok, first.name], [true, 'Pat iPad'], 'the name is tidied');
    assert.deepEqual(store.get('Pat iPad').settings, { view: { topInset: 48 } });
    assert.equal(store.get('pat ipad').ok, false, 'names are exact');

    // overwrite keeps ONE profile per name; the list is newest first
    store.save('Zweit', { a: 1 });
    store.save('Pat iPad', { view: { topInset: 56 } });
    assert.deepEqual(store.list().map((p) => p.name), ['Pat iPad', 'Zweit']);
    assert.equal(store.get('Pat iPad').settings.view.topInset, 56);

    // a restart of the connector finds them again
    store = createProfileStore(file);
    assert.deepEqual(store.list().map((p) => p.name).sort(), ['Pat iPad', 'Zweit']);
    assert.equal(store.get('Zweit').settings.a, 1);

    // bounds and junk
    assert.equal(store.save('', { a: 1 }).ok, false, 'no name');
    assert.equal(store.save('x', null).ok, false, 'no settings');
    assert.equal(store.save('x', [1]).ok, false, 'an array is no settings object');
    assert.equal(store.save('x', { big: 'y'.repeat(MAX_BYTES) }).ok, false, 'too large');
    assert.equal(store.save('A'.repeat(100), { a: 1 }).name.length, 40, 'a long name is cut');
    assert.equal(store.save('__proto__', { a: 1 }).ok, true, 'odd names are only names');
    assert.equal(({}).polluted, undefined);
    for (let i = 0; i < MAX_PROFILES; i += 1) store.save(`p${i}`, { i });
    assert.equal(store.save('one too many', { a: 1 }).ok, false, `more than ${MAX_PROFILES} profiles`);
    assert.equal(store.save('p0', { i: 'again' }).ok, true, 'overwriting still works when full');

    // a broken file is not fatal
    fs.writeFileSync(file, '{ not json');
    assert.deepEqual(createProfileStore(file).list(), []);

    // an unwritable target reports the failure and keeps the memory consistent
    const bad = createProfileStore(path.join(dir, 'no-such-dir', 'profiles.json'));
    const failed = bad.save('X', { a: 1 });
    assert.equal(failed.ok, false);
    assert.deepEqual(bad.list(), []);

    console.log('profiles: ok');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
