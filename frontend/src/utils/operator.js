// What the strip header shows for a callsign's operator.
//
// `airlines` is { ICAO designator: what a controller says } from the backend
// (radiotelephony callsigns - "TUI" -> "TUI JET" - see EddfChartData.airlineNames).
//
// An airline callsign is the 3-letter designator followed by a flight ident
// that starts with a digit ("TUI4AB", "DLH9HG", "BAW16"). Anything else - a
// registration like "DEABC", a private callsign - must NOT be decoded just
// because its first three letters happen to equal some airline's designator
// (the table now covers ~5700 of them, so that would happen).
//
// Fallback: IVAO's own remark convention for "no ICAO designator, here is the
// operator name" is "RMK/CS/GECKO".
export function decodeOperator(callsign, airlines, remarks) {
  const cs = (callsign || '').toUpperCase();
  const designator = /^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : null;
  if (designator && airlines?.[designator]) return airlines[designator];
  const fromRemarks = (remarks || '').match(/CS\/([A-Z0-9]+)/i);
  return fromRemarks ? fromRemarks[1].toUpperCase() : null;
}
