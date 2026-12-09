// Who has a strip right now, as far as THIS station is concerned - the basis of the
// board's "comes back by itself" rule. A strip taken off the board (released, handed
// off, removed with the X) returns when it is handed (back) to this station: Aurora then
// reports it as assumed by me, or - from another controller - as offered to me (next
// station = me).
//
// The rule needs the CHANGE, not the state. While a release/hand-off is still under way
// Aurora keeps reporting "assumed by me", and that repeat must not undo the hiding: the
// old rule ("archived and assumed by me -> un-hide") made a released strip pop back onto
// the board a moment after it vanished, unassumed once the release went through.
const stateOf = (strip, own) => {
  if (!own) return '';
  if (strip.assumedStation === own) return 'mine';
  // offered by ANOTHER controller - after my own release nextStation may still name me
  if (strip.nextStation === own && strip.assumedStation) return 'offered';
  return '';
};

function createHandoffWatch() {
  const last = new Map(); // callsign -> 'mine' | 'offered' | ''
  return {
    // Call for EVERY update of a strip (the state is remembered); true when this update
    // hands the strip to `own` - it was neither mine nor offered to me before.
    handedToMe(strip, own) {
      const now = stateOf(strip, own);
      const before = last.get(strip.callsign) || '';
      last.set(strip.callsign, now);
      return now !== '' && now !== before;
    },
    forget(callsign) {
      last.delete(callsign);
    },
  };
}

module.exports = { createHandoffWatch };

// `node src/strips/handoffWatch.js` - the cases the old state-based rule got wrong.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const ME = 'EDDF_APP';
  const s = (assumedStation = '', nextStation = '') => ({ callsign: 'DLH1', assumedStation, nextStation });
  const watch = createHandoffWatch();

  // release in flight: Aurora still says "mine" - repeats are no hand-over
  assert.equal(watch.handedToMe(s(ME), ME), true, 'first sighting as mine counts as a hand-over (nothing is hidden yet)');
  assert.equal(watch.handedToMe(s(ME), ME), false, 'a repeat of "still mine" is not a hand-over');
  assert.equal(watch.handedToMe(s(ME), ME), false);
  assert.equal(watch.handedToMe(s(''), ME), false, 'released');
  assert.equal(watch.handedToMe(s(''), ME), false);

  // handed back later
  assert.equal(watch.handedToMe(s('EDDF_TWR'), ME), false, 'someone else has it');
  assert.equal(watch.handedToMe(s('EDDF_TWR', ME), ME), true, 'offered back to me by that controller');
  assert.equal(watch.handedToMe(s('EDDF_TWR', ME), ME), false, 'the offer is reported once');
  assert.equal(watch.handedToMe(s(ME), ME), true, 'and assuming it is a hand-over again (harmless)');
  assert.equal(watch.handedToMe(s(ME), ME), false);

  // nextStation naming me without anyone having the strip is no offer (e.g. right after my own release)
  const w2 = createHandoffWatch();
  assert.equal(w2.handedToMe(s('', ME), ME), false, 'nobody offers it - no hand-over');
  // my own hand-off to somebody else
  assert.equal(w2.handedToMe(s(ME), ME), true);
  assert.equal(w2.handedToMe(s('', 'EDDF_TWR'), ME), false);

  // forgetting: a strip that left and came back is a new sighting
  const w3 = createHandoffWatch();
  w3.handedToMe(s(ME), ME);
  w3.forget('DLH1');
  assert.equal(w3.handedToMe(s(ME), ME), true);

  // without a known own callsign nothing is ever handed to "me"
  assert.equal(createHandoffWatch().handedToMe(s(ME), null), false);

  console.log('handoffWatch: ok');
}
