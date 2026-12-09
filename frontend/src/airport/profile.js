// The active airport profile - one JSON per airport (airports/<ICAO>.json, shape: README "Airport profiles").
// Frankfurt is compiled in as the default, so a plain `node file.check.mjs` and an offline start still work.
// main.jsx swaps in the profile the connector serves (GET airport.json) BEFORE any other module is loaded;
// from then on every module may read it once at import time. Changing the airport = reloading the page.
import eddf from '../../../airports/EDDF.json' with { type: 'json' };

let current = eddf;

export function setAirportProfile(profile) {
  current = profile;
}

export const airport = () => current;

// "V151-178" -> V151 ... V178; anything else stays as it is. Lets a profile list a stand block compactly.
export function expandStands(list) {
  return (list || []).flatMap((item) => {
    const m = /^([A-Z]*)(\d+)-(\d+)$/i.exec(String(item).trim());
    if (!m) return [String(item).trim().toUpperCase()];
    const [, prefix, from, to] = m;
    const out = [];
    for (let n = Number(from); n <= Number(to) && out.length < 500; n += 1) out.push(`${prefix.toUpperCase()}${n}`);
    return out;
  });
}

// A callsign of a station that belongs to this airport's neighbourhood ("EDDF_TWR", "EDGG_CTR"): the airport's own
// prefix plus its centre/FIR prefixes (profile.stationPrefixes).
export const isNearbyStation = (station) => airport().stationPrefixes.some((p) => String(station).startsWith(`${p}_`));
