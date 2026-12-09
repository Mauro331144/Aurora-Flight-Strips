import { airport } from '../airport/profile.js';

// Predefined CPDLC-style phrases sent verbatim via Aurora's private-message
// command (#MSGPM) - mainly useful for /T text-only pilots. These are
// placeholder examples: edit freely to match your sector's phraseology and
// actual frequencies (settings menu, QUICK SELECT).
// The frequencies are Frankfurt's: any other airport starts with the phrases
// alone, so no pilot is ever sent a Frankfurt frequency by a default macro.
const HOME = airport().icao === 'EDDF';

export const TEXT_MACROS = [
  HOME ? 'CONTACT TOWER 119.900' : 'CONTACT TOWER',
  HOME ? 'CONTACT APPROACH 120.750' : 'CONTACT APPROACH',
  HOME ? 'CONTACT GROUND 121.900' : 'CONTACT GROUND',
  'DESCEND FL070',
  'CLIMB FL350',
  'REDUCE SPEED 250',
  'RESUME OWN NAVIGATION',
  'EXPECT ILS APPROACH',
  'CHECK ALTIMETER SETTING',
];
