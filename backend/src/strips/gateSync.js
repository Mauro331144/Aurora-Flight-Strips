// Gates labelled in this tool are shared through Aurora: sent with #LBGTE and read
// back from every position record (field "Assigned gate"). That is how a gate
// reaches the OTHER users of the tool - each connector runs on its own PC next to
// its own Aurora, the only thing they share is the network behind it. Aurora's
// value is the shared one:
//   - Aurora names a gate that differs from ours: take it (somebody else labelled
//     it, it was set in Aurora itself, or this connector was restarted).
//   - Aurora's gate is gone although we had seen one: somebody cleared it - ours
//     goes too (a gate that only ever came from the live position stays).
//   - While our own #LBGTE is on its way, an older value in a position record is
//     not news.
// A gate Aurora refused (or never saw) simply stays local.
const norm = (gate) => String(gate ?? '').trim().toUpperCase();

function createGateSync() {
  const pushing = new Map(); // callsign -> the gate being sent to Aurora right now
  const seen = new Map(); // callsign -> the gate Aurora last had (from a record or our own #LBGTE)
  return {
    // For every update of a strip: null (nothing to do) | { gate } (take Aurora's) | { clear: true }.
    decide(strip) {
      const callsign = strip.callsign;
      if (pushing.has(callsign)) return null;
      const aurora = norm(strip.assignedGate);
      if (aurora) {
        seen.set(callsign, aurora);
        return aurora === norm(strip.gate) ? null : { gate: aurora };
      }
      if (!seen.has(callsign)) return null;
      seen.delete(callsign);
      return norm(strip.gate) && strip.gateSource !== 'auto' ? { clear: true } : null;
    },
    push(callsign, gate) {
      pushing.set(callsign, norm(gate));
    },
    pushed(callsign, gate, ok) {
      pushing.delete(callsign);
      if (ok) seen.set(callsign, norm(gate));
    },
    forget(callsign) {
      pushing.delete(callsign);
      seen.delete(callsign);
    },
  };
}

module.exports = { createGateSync };

// `node src/strips/gateSync.js` - what the rules above decide in each case.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const strip = (assignedGate, gate, gateSource) => ({ callsign: 'DLH1', assignedGate, gate, gateSource });

  // somebody else's gate arrives, then stays quiet
  let sync = createGateSync();
  assert.deepEqual(sync.decide(strip('A12', undefined, undefined)), { gate: 'A12' }, 'Aurora has a gate we do not: take it');
  assert.equal(sync.decide(strip('A12', 'A12', 'aurora')), null, 'now equal: nothing to do');
  assert.deepEqual(sync.decide(strip('C7', 'A12', 'aurora')), { gate: 'C7' }, 'somebody changes it: follow');
  assert.equal(sync.decide(strip(' c7 ', 'C7', 'aurora')), null, 'case and spaces do not make a difference');

  // our own #LBGTE: the old value in a record that is already on its way is not news
  sync = createGateSync();
  sync.push('DLH1', 'b3');
  assert.equal(sync.decide(strip('A12', 'B3', 'manual')), null, 'push under way: an older Aurora value is ignored');
  sync.pushed('DLH1', 'b3', true);
  assert.equal(sync.decide(strip('B3', 'B3', 'manual')), null, 'confirmed');
  assert.deepEqual(sync.decide(strip('', 'B3', 'manual')), { clear: true }, 'cleared in Aurora afterwards: ours goes too');
  assert.equal(sync.decide(strip('', '', null)), null, '... once');

  // cleared remotely, but a live-position gate was never in Aurora
  sync = createGateSync();
  sync.decide(strip('V9', 'V9', 'auto'));
  assert.equal(sync.decide(strip('', 'V9', 'auto')), null, 'an automatic stand is not cleared');

  // a refusal keeps the gate local and does not turn into a "cleared" later
  sync = createGateSync();
  sync.push('DLH1', 'D4');
  sync.pushed('DLH1', 'D4', false);
  assert.equal(sync.decide(strip('', 'D4', 'manual')), null, 'never confirmed by Aurora: stays');
  assert.equal(sync.decide(strip('', 'D4', 'manual')), null);

  // a strip that left and came back is a new sighting
  sync = createGateSync();
  sync.decide(strip('A1', 'A1', 'aurora'));
  sync.forget('DLH1');
  assert.equal(sync.decide(strip('', 'A1', 'aurora')), null, 'forgotten: no "cleared" for a strip we have not seen with a gate');

  console.log('gateSync: ok');
}
