// `node frontend/src/settings/settings.check.mjs` - validation, persistence and profile import/export of the
// settings menu. Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import { sanitize, DEFAULT_SETTINGS, exportProfile, parseProfile } from './schema.js';
import { createSettingsStore } from './store.js';

// --- defaults are complete, and "nothing stored" == defaults ---
assert.deepEqual(sanitize({}), DEFAULT_SETTINGS);
assert.deepEqual(Object.keys(DEFAULT_SETTINGS), ['view', 'board', 'header', 'colors', 'quick', 'warnings', 'sound', 'interaction']);
assert.equal(DEFAULT_SETTINGS.view.columns, 'auto', 'columns follow the seat + neighbouring stations unless chosen');
assert.equal(DEFAULT_SETTINGS.board.inboundWindowMin, 30, 'the 30 minute window stays the default');
assert.equal(DEFAULT_SETTINGS.board.radiusNm, 200);
assert.deepEqual(
  [DEFAULT_SETTINGS.view.gateOnOutbound, DEFAULT_SETTINGS.board.inboundSort, DEFAULT_SETTINGS.board.outboundSort],
  ['auto', 'auto', 'auto'],
  'gate and default sorts follow the seat (utils/seatView.js) unless chosen'
);
assert.deepEqual(DEFAULT_SETTINGS.quick.speedPresets, ['300', '280', '250', '220', '200', '180', '170'], 'the speed picker looks as before');
assert.equal(DEFAULT_SETTINGS.quick.macros.length, 9, 'the built-in text macros are the default');
assert.ok(Object.values(DEFAULT_SETTINGS.warnings).every(Boolean), 'warnings and confirmations default to on');
assert.equal(DEFAULT_SETTINGS.sound.volume, 100, '100% = the tones as they always were');

// --- anything invalid falls back, wrong types included ---
const bad = sanitize({
  view: { columns: 'nope', layout: 5, size: null, autoCollapse: 'yes', onlyMine: 1 },
  board: { inboundWindowMin: 99, radiusNm: '100', inboundSort: 'eto', outboundSort: 'x' },
  header: { qnhUnit: 'psi', utc: 0 },
  colors: { contrast: 'high', palette: 'rainbow', dim: 'strong' },
  sound: { volume: 'loud', emergencySound: 'foghorn', repeatEmergency: '20', categories: { coord: false, transfer: 'no' } },
  interaction: 'left',
  foo: { bar: 1 },
});
assert.equal(bad.view.columns, 'auto');
assert.equal(bad.view.layout, 'auto');
assert.equal(bad.view.size, 'normal');
assert.equal(bad.view.autoCollapse, false, 'a string is no boolean');
assert.equal(bad.board.inboundWindowMin, 30, '99 is not one of 15/30/45/60');
assert.equal(bad.board.radiusNm, 100, 'a numeric string is accepted for a numeric option');
assert.equal(bad.board.inboundSort, 'eto');
assert.equal(bad.board.outboundSort, 'auto', 'an unknown sort falls back to the seat default');
assert.equal(sanitize({ board: { outboundSort: 'apron' } }).board.outboundSort, 'auto', 'the removed "Apron-Bereich" sort (earlier menu version) falls back to the seat default');
assert.equal(DEFAULT_SETTINGS.view.topInset, 'auto', 'the iPad top spacing follows the device unless chosen');
assert.equal(sanitize({ view: { topInset: 32 } }).view.topInset, 32);
assert.equal(sanitize({ view: { topInset: 'auto' } }).view.topInset, 'auto');
assert.equal(sanitize({ view: { topInset: 64 } }).view.topInset, 64, 'the steps go up to 96 px');
assert.equal(sanitize({ view: { topInset: 44 } }).view.topInset, 44, '44 px: between the 40 and 48 that the controller\'s iPad needs');
assert.equal(sanitize({ view: { topInset: 100 } }).view.topInset, 'auto', 'beyond the last step: auto');
assert.equal(sanitize({ view: { topInset: 17 } }).view.topInset, 'auto', 'a value that is no step falls back to auto');
assert.equal(sanitize({ view: { topInset: '40' } }).view.topInset, 'auto', 'a text is no step either');
assert.equal(sanitize({ view: { gateOnOutbound: true } }).view.gateOnOutbound, 'auto', 'an old boolean is no valid choice any more');
assert.equal(sanitize({ view: { gateOnOutbound: 'on' } }).view.gateOnOutbound, 'on');
assert.equal(bad.header.qnhUnit, 'hpa');
assert.equal(DEFAULT_SETTINGS.header.windComponents, true, 'the wind components show unless switched off');
assert.equal(sanitize({ header: { windComponents: 'no' } }).header.windComponents, true, 'a string is no boolean');
assert.equal(sanitize({ header: { windComponents: false } }).header.windComponents, false);
assert.equal(bad.colors.contrast, 'high');
assert.equal(bad.colors.palette, 'standard');
assert.equal(bad.colors.dim, 'strong');
assert.equal(bad.sound.volume, 100);
assert.equal(bad.sound.emergencySound, 'alarm');
assert.equal(bad.sound.repeatEmergency, 20);
assert.deepEqual(bad.sound.categories, { emergency: true, coord: false, transfer: true });
assert.deepEqual(bad.interaction, DEFAULT_SETTINGS.interaction);
assert.equal('foo' in bad, false, 'unknown keys are dropped');
assert.equal(sanitize({ sound: { volume: 500 } }).sound.volume, 200);
assert.equal(sanitize({ sound: { volume: -5 } }).sound.volume, 0);

// --- lists: cleaned entry by entry ---
const lists = sanitize({
  quick: {
    speedPresets: ['90', '250', '999', 'abc', '250', 280, '', null],
    macros: ['  CONTACT TOWER 119.900 ', 'A;B\nC', '', 7],
    favoriteWaypoints: [' debhi ', 'MA-RUN', 'toolongwaypointname1', 'debhi', ''],
    favoriteProcedures: ['marun 4w', 'ANEKI  2L', '#!'],
  },
});
assert.deepEqual(lists.quick.speedPresets, ['090', '250', '280'], '3 digits, <= 480, no duplicates, junk dropped');
assert.deepEqual(lists.quick.macros, ['CONTACT TOWER 119.900', 'A B C', '7'], 'semicolons/line breaks would break the Aurora packet');
assert.deepEqual(lists.quick.favoriteWaypoints, ['DEBHI', 'MARUN', 'TOOLONGWAYPO']);
assert.deepEqual(lists.quick.favoriteProcedures, ['MARUN 4W', 'ANEKI 2L']);
assert.equal(sanitize({ quick: { speedPresets: Array.from({ length: 40 }, (_, i) => String(100 + i)) } }).quick.speedPresets.length, 12, 'list length is capped');
assert.deepEqual(sanitize({ quick: { macros: 'x' } }).quick.macros, DEFAULT_SETTINGS.quick.macros, 'not a list -> default');
assert.deepEqual(sanitize({ quick: { macros: [] } }).quick.macros, [], 'an emptied list stays empty (the user removed them all)');

// --- profile export/import ---
const custom = sanitize({ view: { columns: 'outbound', size: 'large' }, quick: { speedPresets: ['250', '210'] } });
assert.deepEqual(parseProfile(exportProfile(custom)), custom, 'export -> import is lossless');
assert.deepEqual(parseProfile(JSON.stringify({ view: { columns: 'inbound' } })).view.columns, 'inbound', 'a bare settings object works too');
assert.equal(parseProfile('not json'), null);
assert.equal(parseProfile('[1,2]'), null);
assert.equal(parseProfile('null'), null);
assert.equal(parseProfile(JSON.stringify({ 'aurora-connector-profile': 1, settings: { view: { size: 'huge' } } })).view.size, 'normal', 'imports are sanitized');

// --- store: persistence, change notification, structure sharing ---
const fake = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data };
};
let storage = fake();
let applied = 0;
let store = createSettingsStore(storage, () => (applied += 1));
let notified = 0;
store.subscribe(() => (notified += 1));
const before = store.get();
store.set('view.columns', 'both');
assert.equal(store.get().view.columns, 'both');
assert.equal(notified, 1);
assert.equal(applied, 1);
assert.equal(store.get().quick, before.quick, 'untouched sections keep their reference (no needless re-render)');
store.set('view.columns', 'both');
assert.equal(notified, 1, 'setting the same value again is not a change');
store.set('view.columns', 'garbage');
assert.equal(store.get().view.columns, 'auto', 'an invalid value is sanitized, not stored');
store.set('quick.speedPresets', ['250', '210']);
assert.deepEqual(JSON.parse(storage.data.get('aurora-connector.settings')).quick.speedPresets, ['250', '210'], 'persisted as JSON');
store = createSettingsStore(storage);
assert.deepEqual(store.get().quick.speedPresets, ['250', '210'], 'a new store (page reload) reads it back');
store.resetSection('quick');
assert.deepEqual(store.get().quick, DEFAULT_SETTINGS.quick);
store.set('sound.volume', 40);
store.replace(custom);
assert.equal(store.get().sound.volume, 100, 'replace swaps the whole profile');
store.resetAll();
assert.deepEqual(store.get(), DEFAULT_SETTINGS);

// --- robustness: corrupt storage, no storage, old sound switches ---
storage = fake();
storage.setItem('aurora-connector.settings', '{broken');
assert.deepEqual(createSettingsStore(storage).get(), DEFAULT_SETTINGS);
assert.deepEqual(createSettingsStore(null).get(), DEFAULT_SETTINGS, 'works without localStorage (private browsing)');
storage = fake();
storage.setItem('aurora-connector.soundCategories', JSON.stringify({ emergency: false, coord: true, transfer: false }));
assert.deepEqual(createSettingsStore(storage).get().sound.categories, { emergency: false, coord: true, transfer: false }, 'old Sound-Management choice is carried over once');
storage.setItem('aurora-connector.settings', JSON.stringify(sanitize({ sound: { categories: { emergency: true } } })));
assert.equal(createSettingsStore(storage).get().sound.categories.transfer, true, 'once the new key exists the old one is ignored');

console.log('settings.check.mjs: ok');
