// An inbound that has landed and rolls out slowly has no use for the labels the
// approach controller set (speed, altitude, waypoint): they are cleared by
// themselves, once per landing. The moment this holds for a strip:
//   - an EDDF arrival (not a flight that also departs from EDDF),
//   - assumed by THIS station (Aurora refuses labels on traffic that is not),
//   - on the ground - Aurora's on-ground flag, or an altitude no higher than the
//     field elevation plus a margin - and slower than 50 kt (speed and altitude
//     are Aurora's own #TRPOS values; '' is "unknown", never 0).
// `decide` says "clear the labels now" only if some label is still set, and marks
// the landing handled either way: a label the controller sets while the aircraft
// taxis (a ground instruction in the waypoint field, say) stays. Above the limit
// altitude it is airborne again - the next landing is a new one.
const AIRBORNE_MARGIN_FT = 100;
const TAXI_SPEED_KT = 50;
// the airport this is asked for - { icao, elevationFt } (the airport profile; server.js hands in its getter, so a
// changed airport counts at once). The field elevation is the same number as the frontend's utils/airborne.js.
const FRANKFURT = () => ({ icao: 'EDDF', elevationFt: 361 });

const num = (v) => (v === '' || v == null ? NaN : Number(v));

function createLandedWatch(airport = FRANKFURT) {
  const handled = new Set(); // callsigns whose current landing was looked at already
  return {
    decide(strip, ownCallsign) {
      const callsign = strip.callsign;
      const { icao, elevationFt } = airport();
      const altitude = num(strip.altitude);
      if (Number.isFinite(altitude) && altitude > elevationFt + AIRBORNE_MARGIN_FT) {
        handled.delete(callsign);
        return false;
      }
      if (handled.has(callsign)) return false;
      if (!ownCallsign || strip.assumedStation !== ownCallsign) return false;
      if (strip.arrival !== icao || strip.departure === icao) return false;
      const onGround = strip.onGround === '1' || Number.isFinite(altitude); // a known altitude here is a low one
      const speed = num(strip.speed);
      if (!onGround || !Number.isFinite(speed) || speed >= TAXI_SPEED_KT) return false;
      handled.add(callsign);
      return [strip.altitudeLabel, strip.speedLabel, strip.waypointLabel].some((label) => String(label ?? '') !== '');
    },
    forget(callsign) {
      handled.delete(callsign);
    },
  };
}

module.exports = { createLandedWatch };

// `node src/strips/landedWatch.js` - what is decided in each case.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const ME = 'EDDF_S_TWR';
  const inbound = (extra) => ({
    callsign: 'DLH1', arrival: 'EDDF', departure: 'EDDM', assumedStation: ME,
    altitude: '364', speed: '30', onGround: '1', altitudeLabel: '180', speedLabel: '210', waypointLabel: 'DEBHI', ...extra,
  });

  // landed, slow, labels set: cleared - once
  let watch = createLandedWatch();
  assert.equal(watch.decide(inbound(), ME), true, 'on the ground below 50 kt with labels: clear');
  assert.equal(watch.decide(inbound(), ME), false, 'once per landing (the label commands send updates of their own)');
  assert.equal(watch.decide(inbound({ waypointLabel: 'A12' }), ME), false, 'a label set while taxiing stays');

  // the limits: "slower than 50" and "not above field elevation + margin"
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound({ speed: '50' }), ME), false, '50 kt is not slower than 50');
  assert.equal(watch.decide(inbound({ speed: '49' }), ME), true);
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound({ onGround: '0', altitude: '500' }), ME), false, 'airborne');
  assert.equal(watch.decide(inbound({ onGround: '', altitude: '' }), ME), false, 'no altitude and no flag: not known to be on the ground');
  assert.equal(watch.decide(inbound({ speed: '' }), ME), false, 'unknown speed is never 0');
  assert.equal(watch.decide(inbound({ onGround: '1', altitude: '' }), ME), true, 'the on-ground flag alone is enough');
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound({ onGround: '0', altitude: '380' }), ME), true, 'a low altitude alone is enough');

  // who and what
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound({ assumedStation: 'EDDF_TWR' }), ME), false, 'assumed by somebody else: labels are not ours to clear');
  assert.equal(watch.decide(inbound(), null), false, 'own callsign unknown');
  assert.equal(watch.decide(inbound({ arrival: 'EDDL', departure: 'EDDF' }), ME), false, 'an outbound');
  assert.equal(watch.decide(inbound({ arrival: 'EDDF', departure: 'EDDF' }), ME), false, 'a local flight is no inbound');
  assert.equal(watch.decide(inbound({ arrival: '' }), ME), false, 'no flight plan yet');

  // nothing set: handled without a clear, and what is set later stays
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound({ altitudeLabel: '', speedLabel: '', waypointLabel: '' }), ME), false);
  assert.equal(watch.decide(inbound(), ME), false, 'the landing was handled already');

  // airborne again: the next landing is a new one; a removed strip starts over
  watch = createLandedWatch();
  assert.equal(watch.decide(inbound(), ME), true);
  assert.equal(watch.decide(inbound({ onGround: '0', altitude: '2500', speed: '160' }), ME), false);
  assert.equal(watch.decide(inbound(), ME), true, 'landed again');
  watch.forget('DLH1');
  assert.equal(watch.decide(inbound(), ME), true, 'forgotten strip: new sighting');

  // another airport: its own code and its own field elevation (Munich: 1487 ft)
  const munich = createLandedWatch(() => ({ icao: 'EDDM', elevationFt: 1487 }));
  const atMunich = (extra) => inbound({ arrival: 'EDDM', departure: 'EDDF', altitude: '1490', ...extra });
  assert.equal(munich.decide(atMunich(), ME), true, 'an EDDM arrival at EDDM field height');
  assert.equal(createLandedWatch(() => ({ icao: 'EDDM', elevationFt: 1487 })).decide(inbound(), ME), false, 'a Frankfurt arrival is no business of Munich');
  assert.equal(createLandedWatch(() => ({ icao: 'EDDM', elevationFt: 1487 })).decide(atMunich({ onGround: '0', altitude: '1700' }), ME), false, 'above field + margin');

  console.log('landedWatch: ok');
}
