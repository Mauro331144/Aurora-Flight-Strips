// `node frontend/src/settings/profileSync.check.mjs` - the automatic back-up of the linked settings profile. Not imported by the app.
import assert from 'node:assert/strict';
import { createSettingsStore } from './store.js';
import { startAutosave } from './profileSync.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const DELAY = 30;

// A store on a throw-away storage, a recording save(), a name we can change.
function setup(name = 'Mauro iPad', save) {
  const saved = [];
  const state = { name };
  const store = createSettingsStore({ getItem: () => null, setItem: () => {} });
  const stop = startAutosave(
    save ?? ((n, settings) => {
      saved.push({ name: n, columns: settings.view.columns });
      return Promise.resolve({ ok: true });
    }),
    { store, delayMs: DELAY, getName: () => state.name }
  );
  return { saved, state, store, stop };
}

// A burst of changes is ONE push with the final settings, a moment after the last change.
{
  const { saved, store, stop } = setup();
  store.set('view.columns', 'inbound');
  store.set('view.columns', 'outbound');
  store.set('view.columns', 'both');
  assert.equal(saved.length, 0, 'not at once');
  await wait(DELAY * 3);
  assert.deepEqual(saved, [{ name: 'Mauro iPad', columns: 'both' }]);
  stop();
}

// No linked name: nothing leaves the device.
{
  const { saved, store, stop } = setup('');
  store.set('view.columns', 'inbound');
  await wait(DELAY * 3);
  assert.deepEqual(saved, []);
  stop();
}

// The name counts when the timer fires: unlinked in between = no push; linked in between = pushed under it.
{
  const { saved, state, store, stop } = setup('Alt');
  store.set('view.columns', 'inbound');
  state.name = '';
  await wait(DELAY * 3);
  assert.deepEqual(saved, [], 'unlinked before the push');
  store.set('view.columns', 'outbound');
  state.name = 'Neu';
  await wait(DELAY * 3);
  assert.deepEqual(saved, [{ name: 'Neu', columns: 'outbound' }]);
  stop();
}

// A change that changes nothing is no change; stop() cancels a pending push and any later one.
{
  const { saved, store, stop } = setup();
  store.set('view.columns', store.get().view.columns);
  await wait(DELAY * 3);
  assert.deepEqual(saved, [], 'same value: the store does not even notify');
  store.set('view.columns', 'inbound');
  stop();
  store.set('view.columns', 'outbound');
  await wait(DELAY * 3);
  assert.deepEqual(saved, []);
}

// An unreachable connector (rejected save) is not an error - the next change pushes again
// (an unhandled rejection would end this script with an error).
{
  const attempts = [];
  const { store, stop } = setup('Mauro iPad', (name) => {
    attempts.push(name);
    return Promise.reject(new Error('Keine Verbindung zum Connector'));
  });
  store.set('view.columns', 'inbound');
  await wait(DELAY * 3);
  store.set('view.columns', 'outbound');
  await wait(DELAY * 3);
  assert.deepEqual(attempts, ['Mauro iPad', 'Mauro iPad']);
  stop();
}

console.log('profileSync.check.mjs: ok');
