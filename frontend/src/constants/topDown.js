import { ATC_POSITION_GROUPS, roleGroupFor } from './atcPositions.js';

// IVAO top-down: a higher station absorbs the UI rights/visibility of every
// LOWER station that nobody else is currently covering. Low to high, matching
// this tool's 4 modeled tiers (no CTR/FSS - not modeled anywhere else in
// this app either).
export const HIERARCHY = ['delivery', 'apron', 'tower', 'approach'];

// The first position listed for a group (see ATC_POSITION_GROUPS) is that
// group's "whole group" seat - Apron/Tower/Approach Gesamt. Delivery has no
// split, so its one entry trivially plays both roles. Every OTHER listed
// position is a slice of that group that can be staffed separately (the
// granular Online Stations menu offers exactly this same list).
function positionsFor(groupKey) {
  return ATC_POSITION_GROUPS.find((g) => g.key === groupKey)?.positions || [];
}
function gesamtPositionFor(groupKey) {
  return positionsFor(groupKey)[0] || null;
}
function slicesFor(groupKey) {
  return positionsFor(groupKey).slice(1);
}
function groupIsOnline(groupKey, online) {
  return positionsFor(groupKey).some((p) => online.has(p));
}

// Which role-groups does `myPosition` currently effectively cover, given the
// set of OTHER positions marked online (full ATC_POSITION_GROUPS strings,
// e.g. "Süd Approach" - not just "approach")? The controller's own position
// is always implicitly online (they're here, using the tool).
//
// For each level at-or-below mine, the "real" controller for it is the
// lowest-ranked online GROUP at-or-above that level (an online group always
// handles itself and absorbs gaps below it, never above). I cover a level
// only when that real controller turns out to be my own group. A group
// counts as "online" here if ANY of its positions - Gesamt or a specific
// slice - is staffed; WHICH specific slice doesn't matter for this outer
// pass, only effectiveSlicesFor (below) cares about that.
export function effectiveGroupsFor(myPosition, onlinePositions) {
  const myGroup = roleGroupFor(myPosition);
  const myIndex = HIERARCHY.indexOf(myGroup);
  if (myIndex === -1) return new Set([myGroup]); // 'other'/unrecognized - no inheritance semantics apply
  const online = new Set(onlinePositions);
  online.add(myPosition);

  const covered = new Set();
  for (let level = 0; level <= myIndex; level += 1) {
    let controller = null;
    for (let i = level; i < HIERARCHY.length; i += 1) {
      const group = HIERARCHY[i];
      if (group === myGroup || groupIsOnline(group, online)) {
        controller = group;
        break;
      }
    }
    if (controller === myGroup) covered.add(HIERARCHY[level]);
  }
  return covered;
}

// Fine-grained: WITHIN my own group specifically, which named positions do I
// personally cover? Only meaningful for a seat that holds a group's Gesamt
// position - a specific (non-Gesamt) seat only ever covers itself, it never
// absorbs unstaffed siblings (that needs an explicit Gesamt logon, matching
// how a real vACC would expect a full-group takeover to be named, not
// inferred). Example: I'm "Approach Gesamt" and "Süd Approach" logs on
// separately - I keep "Nord Approach"/"Arrival"/"Departure" but lose "Süd
// Approach" specifically (the outer absorption of Tower/Apron/Delivery from
// effectiveGroupsFor is unaffected either way - that only cares whether
// Approach as a GROUP has any online representation at all, which it does).
export function effectiveSlicesFor(myPosition, onlinePositions) {
  const myGroup = roleGroupFor(myPosition);
  const gesamt = gesamtPositionFor(myGroup);
  const slices = slicesFor(myGroup);
  if (slices.length === 0) return new Set([myPosition]); // Delivery: no split to make

  if (myPosition !== gesamt) return new Set([myPosition]);

  const online = new Set(onlinePositions);
  online.add(myPosition);
  const covered = new Set([gesamt]);
  for (const slice of slices) {
    if (!online.has(slice)) covered.add(slice);
  }
  return covered;
}
