// Decides LVO (Low Visibility Operations - the code and the banner kept the older name LVP) from a
// raw METAR string: BKN001 or OVC001, an RVR of 600 m or less, vertical visibility VV///, or an
// explicit CAT II/III remark. A simple regex read of the METAR text Aurora returns for #METAR - not
// a full METAR decoder. Only the current weather counts: a TEMPO/BECMG forecast or the remarks (RMK)
// do not switch it on.
function isLvpMetar(metar) {
  if (!metar) return false;
  const text = metar.toUpperCase().split(/\b(?:TEMPO|BECMG|RMK)\b/)[0];

  if (/\b(?:BKN|OVC)001(?![0-9])/.test(text)) return true;

  // R25R/0350, R25R/0350V0600, R25R/M0050 (M = below the value); P2000 (above) is not low
  for (const rvr of text.matchAll(/\bR\d{2}[LRC]?\/([PM]?)(\d{4})/g)) {
    if (rvr[1] !== 'P' && Number(rvr[2]) <= 600) return true;
  }

  if (/\bVV\/{3}(?![A-Z0-9])/.test(text)) return true;

  if (/\bCAT\s?(II|III|2|3)\b/.test(text)) return true;

  return false;
}

module.exports = { isLvpMetar };

// `node src/aurora/metarLvp.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const base = 'EDDF 131350Z 27008KT 9999 FEW030 18/12 Q1015';
  assert.equal(isLvpMetar(`${base} NOSIG`), false, 'normal weather');
  assert.equal(isLvpMetar(null), false);
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0350 R25R/0350 FG VV002 08/08 Q1018 CAT III NOSIG'), true, 'RVR + CAT III remark');
  // ceiling 100 ft
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0800 BKN001 08/08 Q1018'), true, 'BKN001');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0800 OVC001 08/08 Q1018'), true, 'OVC001');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0800 OVC001CB 08/08 Q1018'), true, 'OVC001 with a cloud type');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0800 BKN010 08/08 Q1018'), false, 'BKN010 is 1000 ft');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0800 FEW001 08/08 Q1018'), false, 'FEW001 is no ceiling');
  // RVR: 600 m or less counts (was: below 600)
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0600 R25R/0600 FG 08/08 Q1018'), true, 'RVR 600');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0700 R25R/0650 FG 08/08 Q1018'), false, 'RVR 650');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0700 R07C/0900 R25R/0550 FG 08/08 Q1018'), true, 'any runway of several');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0200 R25R/0350V0600 FG 08/08 Q1018'), true, 'variable RVR');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0200 R25R/M0050 FG 08/08 Q1018'), true, 'RVR below 50');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 9999 R25R/P2000 NSC 08/08 Q1018'), false, 'RVR above 2000');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 9999 R25R/P0600 NSC 08/08 Q1018'), false, 'RVR above 600');
  // vertical visibility
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0100 FG VV/// 08/08 Q1018'), true, 'VV/// before a blank (the old pattern missed it)');
  assert.equal(isLvpMetar('EDDF 131350Z 27003KT 0100 FG VV///'), true, 'VV/// at the end');
  // only the current weather
  assert.equal(isLvpMetar(`${base} TEMPO 0400 BKN001`), false, 'TEMPO group');
  assert.equal(isLvpMetar(`${base} BECMG R25R/0300 OVC001`), false, 'BECMG group');
  assert.equal(isLvpMetar(`${base} RMK CAT III`), false, 'remark');
  console.log('metarLvp: ok');
}
