import { effectiveGroupsFor, effectiveSlicesFor } from '../constants/topDown.js';
import { isInbound, isOutbound } from './boardFilter.js';
import { airport } from '../airport/profile.js';

// Which board columns a seat works on - by the same top-down logic as the
// buttons (constants/topDown.js), NOT by the seat's name alone: a seat covers
// whatever lower stations nobody else staffs, so e.g. "Approach Gesamt" sees
// departures exactly as long as nobody is logged on as "Departure".
//
//   Delivery               -> Outbound
//   Apron, Tower           -> Inbound + Outbound (taxi-in, gates, runway)
//   Approach               -> Inbound (Gesamt/Nord/Süd/Arrival slices) and
//                             Outbound only through the "Departure" slice
//
// An unrecognised position (no top-down semantics) sees both.
// (the columns of each Approach position are part of the airport profile: profile.seats.approachColumns)
const APPROACH_SLICE_COLUMNS = airport().seats.approachColumns;

export function autoColumns(position, onlinePositions) {
  const groups = effectiveGroupsFor(position, onlinePositions);
  const slices = effectiveSlicesFor(position, onlinePositions);
  const cols = new Set();
  if (groups.has('delivery')) cols.add('outbound');
  if (groups.has('apron') || groups.has('tower')) {
    cols.add('inbound');
    cols.add('outbound');
  }
  if (groups.has('approach')) {
    for (const slice of slices) (APPROACH_SLICE_COLUMNS[slice] || []).forEach((c) => cols.add(c));
  }
  if (groups.has('other')) {
    cols.add('inbound');
    cols.add('outbound');
  }
  return { inbound: cols.has('inbound'), outbound: cols.has('outbound') };
}

// What the board actually shows: the chosen setting ('auto' = autoColumns),
// plus any column holding an emergency strip - an emergency never hides behind
// a column the seat does not normally work on.
export function visibleColumns({ setting, position, online, strips, windowMin }) {
  const wanted =
    setting === 'both' ? { inbound: true, outbound: true }
    : setting === 'inbound' ? { inbound: true, outbound: false }
    : setting === 'outbound' ? { inbound: false, outbound: true }
    : autoColumns(position, online);
  let inbound = wanted.inbound || strips.some((s) => s.emergency && isInbound(s, windowMin));
  let outbound = wanted.outbound || strips.some((s) => s.emergency && isOutbound(s));
  if (!inbound && !outbound) inbound = outbound = true; // never an empty screen
  // the columns that are really not on screen - the board names them in a hint
  return { inbound, outbound, hidden: [!inbound && 'inbound', !outbound && 'outbound'].filter(Boolean) };
}
