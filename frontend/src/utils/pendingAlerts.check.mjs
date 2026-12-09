// `node frontend/src/utils/pendingAlerts.check.mjs` - when a repeating alert tone stops. Not imported by the app.
import assert from 'node:assert/strict';
import { pendingAlerts, pruneAcks } from './pendingAlerts.js';

const none = new Set();
const calm = { strips: [{ callsign: 'A1' }], baylist: [], myGroup: 'tower', ackedEmergencies: none };
assert.deepEqual(pendingAlerts(calm), { emergency: false, crossing: false, baylist: false });

// --- emergency: until THIS device acknowledges it ---
const emg = { ...calm, strips: [{ callsign: 'A1', emergency: true }] };
assert.equal(pendingAlerts(emg).emergency, true);
assert.equal(pendingAlerts({ ...emg, ackedEmergencies: new Set(['A1']) }).emergency, false, 'acknowledged here -> silent');
assert.equal(pendingAlerts({ ...emg, ackedEmergencies: new Set(['B2']) }).emergency, true, 'another strip\'s ack does not count');
assert.equal(pendingAlerts({ ...emg, myGroup: 'delivery' }).emergency, true, 'every seat takes notice of an emergency');

// --- crossing request: Tower seats only, until it is answered ---
const crossing = { ...calm, strips: [{ callsign: 'A1', crossingStatus: 'requested' }] };
assert.equal(pendingAlerts(crossing).crossing, true);
assert.equal(pendingAlerts({ ...crossing, strips: [{ callsign: 'A1', crossingStatus: 'approved' }] }).crossing, false, 'answered');
assert.equal(pendingAlerts({ ...crossing, myGroup: 'apron' }).crossing, false, 'not a tower seat');

// --- baylist offer: Approach seats only, until the strip carries an answer ---
const bay = { ...calm, myGroup: 'approach', strips: [{ callsign: 'A1' }], baylist: [{ callsign: 'A1', sender: 'EDDF_TWR' }] };
assert.equal(pendingAlerts(bay).baylist, true);
assert.equal(pendingAlerts({ ...bay, strips: [{ callsign: 'A1', baylistStatus: { type: 'accepted' } }] }).baylist, false, 'answered');
assert.equal(pendingAlerts({ ...bay, baylist: [{ callsign: 'ZZZ9' }] }).baylist, false, 'offer for a strip we do not have');
assert.equal(pendingAlerts({ ...bay, myGroup: 'tower' }).baylist, false, 'not an approach seat');
assert.equal(pendingAlerts({ ...bay, baylist: undefined }).baylist, false);

// --- acks are forgotten once the flag is gone ---
const acked = new Set(['A1', 'GONE']);
assert.deepEqual([...pruneAcks(acked, [{ callsign: 'A1', emergency: true }, { callsign: 'GONE' }])], ['A1']);
const same = new Set(['A1']);
assert.equal(pruneAcks(same, [{ callsign: 'A1', emergency: true }]), same, 'nothing to prune -> same Set (no re-render)');

console.log('pendingAlerts.check.mjs: ok');
