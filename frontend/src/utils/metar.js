// Wind, QNH and observation time out of a raw METAR - only what the header
// shows, not a METAR decoder. Each part is null when the METAR lacks that
// group (or there is no METAR yet).
export function parseMetarWeather(metar) {
  const text = (metar || '').toUpperCase();
  const wind = text.match(/\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/);
  const qnh = text.match(/\bQ(\d{4})\b/);
  const time = text.match(/\b\d{6}Z\b/);
  return {
    wind: wind && { dir: wind[1], speed: Number(wind[2]), gust: wind[3] ? Number(wind[3]) : null, unit: wind[4] },
    qnh: qnh ? Number(qnh[1]) : null,
    time: time ? time[0] : null, // "141350Z" - the METAR's own day+time group
  };
}

// QNH as the header shows it: hPa as in the METAR ("1015"), or inHg with two
// decimals for a US-style altimeter setting (1 hPa = 0.02953 inHg: 1013 hPa
// -> "29.91", 1029 -> "30.39"). null stays null - no METAR, no value.
export function formatQnh(qnh, unit = 'hpa') {
  if (qnh == null) return null;
  return unit === 'inhg' ? (qnh * 0.02953).toFixed(2) : String(qnh);
}

// "240°/08KT", "240°/08G15KT", "VRB/03KT", "CALM" - METAR notation, the
// direction with a degree sign so it reads as a bearing.
export function formatWind(wind) {
  if (!wind) return null;
  if (wind.speed === 0) return 'CALM';
  const pad = (n) => String(n).padStart(2, '0');
  const speed = `${pad(wind.speed)}${wind.gust ? `G${pad(wind.gust)}` : ''}${wind.unit}`;
  return wind.dir === 'VRB' ? `VRB/${speed}` : `${wind.dir}°/${speed}`;
}

// VMC or IMC of the control zone out of the raw METAR: VMC when the visibility is 5000 m or more
// AND no BKN/OVC layer lies below 1500 ft (015), otherwise IMC. CAVOK counts as VMC. A vertical
// visibility (VV002, VV///) is an obscured sky with a ceiling that low: IMC. Only the current
// weather is read - a TEMPO/BECMG forecast or the remarks do not change it. null when there is no
// METAR or it has no visibility group (the header then shows nothing instead of guessing).
export function visibilityCondition(metar) {
  const text = (metar || '').toUpperCase().split(/\b(?:TEMPO|BECMG|RMK)\b/)[0];
  if (!text.trim()) return null;
  const cavok = /\bCAVOK\b/.test(text);
  // the prevailing visibility is the 4-digit group right after the wind (and the variable-wind group)
  const vis = text.match(/\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+(?:\d{3}V\d{3}\s+)?(\d{4})(?!\d)/);
  if (!cavok && !vis) return null;
  const lowCeiling = [...text.matchAll(/\b(?:BKN|OVC|VV)(\d{3}|\/\/\/)/g)].some(
    (m) => m[1] === '///' || Number(m[1]) < 15
  );
  const visibleEnough = cavok || Number(vis[1]) >= 5000;
  return visibleEnough && !lowCeiling ? 'VMC' : 'IMC';
}
