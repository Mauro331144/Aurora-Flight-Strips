import { airport } from '../airport/profile.js';

// The intersection a departure is cleared to taxi to / start from ("S2", "W10"): one of the
// airport's taxiway letters (profile.taxi.letters; EDDF: M R L S W) and up to two digits. Set with a second tap on TAXI
// (components/fields/TaxiIntersectionPicker.jsx), held in the strip's local field
// `taxiIntersection` and synced to every iPad like the other ground-status fields.
export const TAXI_LETTERS = airport().taxi.letters;
const VALID = new RegExp(`^[${TAXI_LETTERS.join('')}]\\d{0,2}$`);

export const isTaxiIntersection = (value) => VALID.test(String(value ?? ''));

// What one key of the picker does to the value typed so far: a letter sets/replaces the letter and
// keeps the digits, a digit needs a letter first, takes at most two digits and no leading 0,
// 'back' removes the last character.
export function nextIntersection(current, key) {
  const letter = current.charAt(0);
  const digits = current.slice(1);
  if (TAXI_LETTERS.includes(key)) return key + digits;
  if (key === 'back') return current.slice(0, -1);
  if (/^\d$/.test(key) && letter && digits.length < 2 && !(digits === '' && key === '0')) return current + key;
  return current;
}
