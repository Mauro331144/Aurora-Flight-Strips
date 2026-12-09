import { airport } from '../airport/profile.js';

// Small UTC time helpers shared by the inbound 30-minute filter and the
// local-only "IFR CANC" timestamp - both operate on Zulu time, not local
// browser time, since that's what every controller actually works in.

// Aurora's #TRPATHL/#TRPATHA return each fix's ETO as a bare 4-digit HHMM
// string (see mock server / AuroraSyncService.fetchFlightPlan's lastFixEto).
// Returns minutes from now until that ETO, coping with one UTC midnight
// rollover - not more, since a remaining-flight-time filter has no business
// with ETOs more than a few hours out anyway.
export function minutesUntilEto(etoHHMM) {
  if (!etoHHMM || String(etoHHMM).length !== 4) return null;
  const now = new Date();
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const h = parseInt(String(etoHHMM).slice(0, 2), 10);
  const m = parseInt(String(etoHHMM).slice(2), 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  let diff = h * 60 + m - nowMin;
  if (diff < -60) diff += 1440;
  return diff;
}

export function nowUtcHHMM() {
  const now = new Date();
  const h = String(now.getUTCHours()).padStart(2, '0');
  const m = String(now.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

// The airport's published night-time SID restrictions (e.g. EDDF's "22-07lcl"
// on the Quickview chart) are defined in its CIVIL local time (profile.timezone),
// unlike every other time in this file - a real noise-abatement window is tied
// to the local community's actual night, not a fixed Zulu offset. Intl's timeZone
// option reads the correct hour regardless of the device's own OS timezone
// (an iPad could be set to anything) and survives the DST switch
// on its own, which a hardcoded UTC offset would not.
export function airportLocalHour(date = new Date()) {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: airport().timezone,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return parseInt(hourStr, 10) % 24; // some ICU builds print midnight as "24"
}
