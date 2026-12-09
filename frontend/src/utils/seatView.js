import { effectiveGroupsFor } from '../constants/topDown.js';

// What "AUTOMATISCH" means in the settings menu (gate on outbound, default sort
// of both columns): derived from the roles this seat covers right now - the same
// top-down logic as the buttons and the board columns (constants/topDown.js,
// utils/boardColumns.js), so a Tower seat that has absorbed an unstaffed Apron
// gets the Apron view too.
//
//   Tower covered   -> both columns grouped by runway (a tower works per runway)
//   Approach only   -> inbound in landing order (ETO)
//   otherwise       -> the plain defaults (inbound callsign, outbound EOBT)
//
// Apron seats (Gesamt/East/West) get NO view of their own: every aircraft is
// visible to every Apron seat, nothing is grouped or filtered by stand or apron
// area. A split Apron only exists with Delivery online, and Delivery's handover
// (the strip is assumed by the Apron seat) is what puts a strip in its own block.
// Only the gate display follows the seat: shown whenever the seat covers Apron.
export function seatDefaults(position, onlinePositions) {
  const groups = effectiveGroupsFor(position, onlinePositions);
  const tower = groups.has('tower');
  const apron = groups.has('apron');
  const approachOnly = groups.has('approach') && !tower && !apron && !groups.has('delivery');
  return {
    gate: apron,
    inboundSort: tower ? 'runway' : approachOnly ? 'eto' : 'callsign',
    outboundSort: tower ? 'runway' : 'eobt',
  };
}

// The effective values: an explicit choice in the menu wins, 'auto' falls back
// to the seat's defaults.
export function resolveSeatView({ gateSetting, inboundSortSetting, outboundSortSetting, position, online }) {
  const auto = seatDefaults(position, online);
  return {
    gate: gateSetting === 'on' ? true : gateSetting === 'off' ? false : auto.gate,
    inboundSort: inboundSortSetting === 'auto' ? auto.inboundSort : inboundSortSetting,
    outboundSort: outboundSortSetting === 'auto' ? auto.outboundSort : outboundSortSetting,
    auto,
  };
}
