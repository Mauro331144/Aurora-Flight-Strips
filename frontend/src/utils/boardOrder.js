// Ordering of the Inbound/Outbound columns - pure functions, so they can be
// checked without React (boardOrder.check.mjs).
import { minutesUntilEto } from './time.js';
import { t } from '../i18n/index.js';

export function eobtSort(a, b) {
  return (a.eobt || '9999').localeCompare(b.eobt || '9999');
}

export function callsignSort(a, b) {
  return a.callsign.localeCompare(b.callsign);
}

// By the ETO of the last route fix (see boardFilter.js - Aurora has no
// "minutes to touchdown"); strips without path data go last.
export function etoSort(a, b) {
  const ma = minutesUntilEto(a.lastFixEto);
  const mb = minutesUntilEto(b.lastFixEto);
  if (ma === null && mb === null) return callsignSort(a, b);
  if (ma === null) return 1;
  if (mb === null) return -1;
  return ma - mb || callsignSort(a, b);
}

// The settings menu's default sort per column (board.inboundSort /
// outboundSort). Runway sorts by that value (strips without one last), ties by
// the column's own default sort - and doubles as the grouping: groupLabelFor
// names each group, the board puts a header where it changes. Deliberately no
// grouping by stand/apron area: every Apron seat sees every aircraft.
const emptyLast = (x, y) => (x === y ? 0 : x === '' ? 1 : y === '' ? -1 : x.localeCompare(y));

export function sortFor(mode, fallback) {
  if (mode === 'runway') return (a, b) => emptyLast(a.runway || '', b.runway || '') || fallback(a, b);
  if (mode === 'eto') return etoSort;
  if (mode === 'eobt') return eobtSort;
  return callsignSort;
}

export function groupLabelFor(mode) {
  if (mode === 'runway') return (s) => (s.runway ? t('RUNWAY {runway}', { runway: s.runway }) : t('NO RUNWAY'));
  return null;
}

// [{ header?, strip }]: a header wherever the group label changes from the
// strip before (also after a manual move - the headers always describe what is
// really next to each other). No label function = no headers.
export function withGroupHeaders(list, labelFor) {
  let previous = null;
  return list.map((strip) => {
    if (!labelFor) return { strip };
    const label = labelFor(strip);
    const header = label !== previous ? label : undefined;
    previous = label;
    return { header, strip };
  });
}

// Moves the item at fromIndex to toIndex (clamped into range) and returns a
// new array, or the SAME array when nothing moves.
export function reorder(list, fromIndex, toIndex) {
  const clamped = Math.max(0, Math.min(toIndex, list.length - 1));
  if (clamped === fromIndex) return list;
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(clamped, 0, moved);
  return next;
}

// Three tiers, highest first:
// - emergency: always on top, regardless of who has the strip. Not movable.
// - mine: every strip Aurora says is assumed by this station (assumedStation
//   === ownCallsign, so also ones assumed in Aurora itself or before a
//   restart), ordered by assumedAt - the strip's order key. server.js stamps
//   it whenever a strip turns up as mine, so a newly assumed strip has the
//   newest key and lands BELOW the ones already assumed. Manual moves hand
//   the keys around (assumedKeyPatches).
// - rest: the manual order (order.inbound/outbound) first, newcomers after it
//   by the column's default sort.
// Both movable tiers get the step/jump buttons.
export function computeDisplayOrder(strips, manualOrder, defaultSortFn, ownCallsign) {
  const emergency = strips.filter((s) => s.emergency).sort(callsignSort);
  const others = strips.filter((s) => !s.emergency);

  const isMine = (s) => Boolean(ownCallsign) && s.assumedStation === ownCallsign;
  const mine = others
    .filter(isMine)
    .sort((a, b) => (a.assumedAt || 0) - (b.assumedAt || 0) || callsignSort(a, b));
  const rest = others.filter((s) => !isMine(s));

  const byCallsign = new Map(rest.map((s) => [s.callsign, s]));
  let orderedRest;
  if (manualOrder.length > 0) {
    const ordered = manualOrder.filter((cs) => byCallsign.has(cs));
    const orderedSet = new Set(ordered);
    const newcomers = rest.filter((s) => !orderedSet.has(s.callsign)).sort(defaultSortFn);
    orderedRest = [...ordered.map((cs) => byCallsign.get(cs)), ...newcomers];
  } else {
    orderedRest = [...rest].sort(defaultSortFn);
  }
  return { emergency, mine, rest: orderedRest };
}

// Moving a strip inside the "mine" tier = handing the group's assumedAt keys
// around: the sorted keys are re-dealt in the new order, so only the strips
// that actually changed place get a patch, and the key SET stays the same -
// the next real assumption (a newer stamp than all of them) still lands last.
// Missing or tied keys (shouldn't happen once server.js stamps) get fresh
// distinct ones, all in the past for the same reason.
export function assumedKeyPatches(members, fromIndex, toIndex) {
  const next = reorder(members, fromIndex, toIndex);
  if (next === members) return [];
  const sorted = members.map((s) => s.assumedAt || 0).sort((a, b) => a - b);
  const usable = sorted[0] > 0 && sorted.every((k, i) => i === 0 || k > sorted[i - 1]);
  const keys = usable ? sorted : members.map((_, i) => Date.now() - (members.length - i));
  return next
    .map((strip, i) => ({ callsign: strip.callsign, assumedAt: keys[i], changed: strip.assumedAt !== keys[i] }))
    .filter((p) => p.changed)
    .map(({ callsign, assumedAt }) => ({ callsign, assumedAt }));
}
