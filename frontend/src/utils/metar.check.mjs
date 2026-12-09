// `node frontend/src/utils/metar.check.mjs` - header wind/QNH parsing. Not
// imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import { parseMetarWeather, formatWind, formatQnh, visibilityCondition } from './metar.js';

const show = (metar) => {
  const w = parseMetarWeather(metar);
  return [formatWind(w.wind), w.qnh, w.time];
};

assert.deepEqual(show('EDDF 141350Z 24008KT 200V270 9999 FEW040 SCT250 18/09 Q1015 NOSIG'), ['240°/08KT', 1015, '141350Z']);
assert.deepEqual(show('EDDF 141320Z 25015G27KT 9999 BKN030 12/08 Q1009'), ['250°/15G27KT', 1009, '141320Z']);
assert.deepEqual(show('EDDF 141320Z VRB03KT CAVOK 10/05 Q1021 NOSIG'), ['VRB/03KT', 1021, '141320Z']);
assert.deepEqual(show('EDDF 141320Z 00000KT 9999 FEW040 10/05 Q1021'), ['CALM', 1021, '141320Z']);
assert.deepEqual(show('EDDF 131350Z 27003KT 0350 R25R/0350 FG VV002 08/08 Q1018 CAT III NOSIG'), ['270°/03KT', 1018, '131350Z']);
assert.deepEqual(show('EDDF 141350Z 36012MPS 9999 Q1013'), ['360°/12MPS', 1013, '141350Z']);
// Missing groups / no METAR yet -> nulls, never a made-up value.
assert.deepEqual(show('EDDF 141350Z AUTO 9999 FEW040'), [null, null, '141350Z']);
assert.deepEqual(show(''), [null, null, null]);
assert.deepEqual(show(null), [null, null, null]);

// QNH unit of the header (settings): hPa as in the METAR, or inHg.
assert.equal(formatQnh(1015), '1015');
assert.equal(formatQnh(1015, 'hpa'), '1015');
assert.equal(formatQnh(1013, 'inhg'), '29.91');
assert.equal(formatQnh(1029, 'inhg'), '30.39');
assert.equal(formatQnh(1000, 'inhg'), '29.53');
assert.equal(formatQnh(null, 'inhg'), null);
assert.equal(formatQnh(null), null);

// VMC / IMC: visibility >= 5000 m AND no BKN/OVC below 015
const wx = (rest) => visibilityCondition(`EDDF 141350Z 24008KT ${rest} 18/09 Q1015 NOSIG`);
assert.equal(wx('9999 FEW030'), 'VMC');
assert.equal(wx('CAVOK'), 'VMC');
assert.equal(wx('5000 SCT040'), 'VMC', '5000 m is enough');
assert.equal(wx('4999 SCT040'), 'IMC', 'just below 5000 m');
assert.equal(wx('3000 BR BKN030'), 'IMC');
assert.equal(wx('9999 BKN015'), 'VMC', '015 itself is not below 015');
assert.equal(wx('9999 BKN014'), 'IMC', 'BKN below 015');
assert.equal(wx('9999 OVC008'), 'IMC', 'OVC below 015');
assert.equal(wx('9999 FEW005 SCT010 BKN020'), 'VMC', 'FEW/SCT do not count');
assert.equal(wx('9999 FEW012 BKN040'), 'VMC');
assert.equal(wx('9999 SCT008 BKN012CB'), 'IMC', 'a cloud type behind the height');
assert.equal(wx('0350 R25R/0350 FG VV002'), 'IMC');
assert.equal(wx('0100 FG VV///'), 'IMC', 'vertical visibility unknown');
assert.equal(visibilityCondition('EDDF 141350Z 20010KT 180V240 9999 BKN030 18/09 Q1015'), 'VMC', 'variable wind group before the visibility');
assert.equal(visibilityCondition('EDDF 141350Z 20010G25KT 6000 BKN030 18/09 Q1015'), 'VMC', 'gusts');
assert.equal(visibilityCondition('EDDF 141350Z 24008KT 9999 FEW030 18/09 Q1015 TEMPO 3000 BKN008'), 'VMC', 'a TEMPO forecast does not count');
assert.equal(visibilityCondition('EDDF 141350Z 24008KT 9999NDV FEW030 18/09 Q1015'), 'VMC', 'NDV behind the visibility');
assert.equal(visibilityCondition(null), null);
assert.equal(visibilityCondition(''), null);
assert.equal(visibilityCondition('EDDF 141350Z 24008KT FEW030 18/09 Q1015'), null, 'no visibility group: unknown, not guessed');

console.log('metar.check.mjs: wind/QNH parsing and VMC/IMC ok');
