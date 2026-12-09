import { airport, expandStands } from '../airport/profile.js';

// Stands where aircraft roll forward under their own power ("Taxi-Out") -
// no pushback truck, so GroundStatusRow's "PUSH" step doesn't apply and
// shouldn't be offered there at all. The list is part of the airport profile
// (profile.taxi.outStands; EDDF: real stand IDs supplied by the Auftraggeber,
// matching strip.gate's format exactly, e.g. 'V162'; ranges like "V151-178" allowed).
export const TAXI_OUT_STANDS = new Set(expandStands(airport().taxi.outStands));

export function isTaxiOutStand(gate) {
  return TAXI_OUT_STANDS.has((gate || '').trim().toUpperCase());
}
