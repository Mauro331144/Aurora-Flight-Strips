// `node frontend/src/constants/eddfProcedures.check.mjs` - SID suggestion/
// ranking/initial-climb checks against Frankfurt's SID table (airports/EDDF.json,
// procedures.sidTable). Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { suggestSid, sortSidsByDesignator, runway18Last, firstRouteWaypoint, resolveKnownWaypointStem, goAroundRunway, goAroundWaypointForRunway, resolveGoAroundTarget } from './eddfProcedures.js';

const sidTable = JSON.parse(fs.readFileSync(new URL('../../../airports/EDDF.json', import.meta.url), 'utf8')).procedures.sidTable;

const DAY = new Date('2026-10-14T12:00:00Z'); // 14:00 EDDF local
const NIGHT = new Date('2026-10-14T21:00:00Z'); // 23:00 EDDF local
const A320 = { aircraftType: 'A320', wakeTurbulence: 'M' };
const B788 = { aircraftType: 'B788', wakeTurbulence: 'H' };
const A388 = { aircraftType: 'A388', wakeTurbulence: 'J' };

const rank = (waypoint, config, runway, flight, when) =>
  sortSidsByDesignator(suggestSid(waypoint, config, runway, sidTable), flight, when);
const names = (list) => list.map((s) => s.sid);

// The reported case: an A320 on MARUN gets 4W, not 3G.
const a320 = rank('MARUN', '25', undefined, A320, DAY);
assert.equal(a320[0].sid, 'MARUN4W 25C');
assert.equal(a320[0].climb, 70); // yellow cell = FL070, was entered as 4000ft
assert.equal(a320[1].sid, 'MARUN9M 25C');
const eligibleCount = 2 + 3; // 4W, 9M, then the runway-18 (5R)(9S)(8T) - all brackets, but allowed
assert.deepEqual(names(a320.slice(eligibleCount)).sort(), ['MARUN3G 25C', 'MARUN3N 25C', 'MARUN8F 25C']); // reserved for heavies

// 25L column is its own: H is bold there, K plain.
assert.deepEqual(names(rank('MARUN', '25', '25L', A320, DAY)).slice(0, 2), ['MARUN7H 25L', 'MARUN4K 25L']);

// 2-engine heavy: F first; 3/4-engine heavy at night: N first.
assert.equal(rank('MARUN', '25', undefined, B788, DAY)[0].sid, 'MARUN8F 25C');
assert.equal(rank('OBOKA', '25', undefined, B788, DAY)[0].sid, 'OBOKA6G 25C');
assert.equal(rank('MARUN', '25', undefined, A388, NIGHT)[0].sid, 'MARUN3N 25C');

// Runway 07: E for light/medium by day, D at night.
assert.equal(rank('MARUN', '07', undefined, A320, DAY)[0].designator, 'E');
assert.equal(rank('MARUN', '07', undefined, A320, NIGHT)[0].designator, 'D');

// Initial climb is per SID cell, not per runway.
assert.equal(rank('MARUN', '25', undefined, B788, DAY).find((s) => s.designator === 'F').climb, 50);
assert.equal(rank('ULKIG', '25', '18', A320, DAY)[0].climb, 40);

// Every candidate carries the runway a pick writes into the strip: the Centerbahn for a cell merged over
// two columns (unless the strip was cleared for the other one), the cleared runway, or 18 for its column.
assert.deepEqual(rank('MARUN', '25', undefined, A320, DAY).filter((s) => s.runway === '18').map((s) => s.sid).sort(), ['MARUN5R 18', 'MARUN8T 18', 'MARUN9S 18']);
assert.equal(rank('MARUN', '25', undefined, B788, DAY)[0].runway, '25C', '8F sits on 25C+25L: Centerbahn by default');
assert.equal(rank('MARUN', '25', '25L', B788, DAY)[0].runway, '25L', 'cleared for 25L: the merged cell is asked for 25L');
assert.equal(rank('MARUN', '07', undefined, A320, DAY)[0].runway, '07C', '07C+07R: Centerbahn by default');
assert.equal(rank('MARUN', '07', undefined, A320, DAY)[0].sid, 'MARUN6E 07C');

// A strip already on 18 (an 18 SID was picked) still gets the Centerbahn's SIDs - picking one moves the runway back.
const from18 = rank('MARUN', '25', '18', A320, DAY);
assert.equal(from18[0].sid, 'MARUN4W 25C');
assert.ok(from18.some((s) => s.sid === 'MARUN5R 18'));

// Tailwind limit on 18: its SIDs go last, everything else keeps its ranking.
const aneki = rank('ANEKI', '25', undefined, A320, DAY);
assert.equal(aneki[0].sid, 'ANEKI3L 18', 'the chart prefers the 18 SID here');
assert.deepEqual(names(runway18Last(aneki, (s) => s.runway)), ['ANEKI4F 25C', 'ANEKI3L 18']);
const marun = rank('MARUN', '25', undefined, A320, DAY);
const moved = runway18Last(marun, (s) => s.runway);
assert.deepEqual(names(moved.filter((s) => s.runway !== '18')), names(marun.filter((s) => s.runway !== '18')));
assert.ok(moved.slice(-3).every((s) => s.runway === '18'));
const ulkig = rank('ULKIG', '25', undefined, A320, DAY);
assert.deepEqual(names(runway18Last(ulkig, (s) => s.runway)), names(ulkig), 'only 18 SIDs at this waypoint: nothing to move');

// A route starting with DCT: the SID belongs to the first real waypoint after it.
assert.equal(firstRouteWaypoint('DCT MARUN UN601 KONAN'), 'MARUN');
assert.equal(firstRouteWaypoint('dct MARUN dct KONAN'), 'MARUN', 'any case');
assert.equal(firstRouteWaypoint('DCT DCT MARUN8M DCT'), 'MARUN8M', 'also repeated');
assert.equal(firstRouteWaypoint('N0450F350 DCT MARUN'), 'MARUN', 'a speed/level group is no waypoint either');
assert.equal(firstRouteWaypoint('MARUN8M UN601 KONAN'), 'MARUN8M', 'without DCT nothing changes');
assert.equal(firstRouteWaypoint('  MARUN  '), 'MARUN');
for (const empty of ['DCT', 'DCT DCT', '', '   ', null, undefined]) assert.equal(firstRouteWaypoint(empty), '', `nothing but DCT: ${String(empty)}`);
const known = Object.keys(sidTable);
assert.equal(resolveKnownWaypointStem(firstRouteWaypoint('DCT MARUN8M DCT KONAN'), known), 'MARUN', 'the full designator after DCT still resolves to the stem');
assert.ok(suggestSid(resolveKnownWaypointStem(firstRouteWaypoint('DCT TOBAK DCT KOLIN'), known), '25', undefined, sidTable).length > 0, 'DCT TOBAK ... finds the SIDs of TOBAK');

// Cleared runway 18 is not offered twice; unknown waypoints and no table -> nothing.
assert.equal(new Set(names(rank('SULUS', '25', '18', A320, DAY))).size, rank('SULUS', '25', '18', A320, DAY).length);
assert.deepEqual(suggestSid('NOPE', '25', undefined, sidTable), []);
assert.deepEqual(suggestSid('MARUN', '25', undefined, undefined), []);

// go-around: the runway of the field, else the one inside the approach clearance string
assert.equal(goAroundRunway({ runway: '25L', waypointLabel: 'ILSY25R' }), '25L', 'the RWY field wins');
assert.equal(goAroundRunway({ waypointLabel: 'ILSY25R' }), '25R', 'CLRD APP wrote only the approach string');
assert.equal(goAroundRunway({ waypointLabel: 'ils 07c' }), '07C');
assert.equal(goAroundRunway({ waypointLabel: 'RNPX07L' }), '07L');
assert.equal(goAroundRunway({ waypointLabel: 'VIS18' }), '18');
assert.equal(goAroundRunway({ waypointLabel: 'DEBHI' }), null, 'a plain waypoint says nothing about the runway');
assert.equal(goAroundRunway({ waypointLabel: 'KOLIN7A' }), null);
assert.equal(goAroundRunway({}), null);
assert.equal(goAroundRunway(undefined), null);
assert.equal(goAroundWaypointForRunway(goAroundRunway({ waypointLabel: 'ILSZ25R' })), 'MEFTO');
assert.equal(goAroundWaypointForRunway(goAroundRunway({ waypointLabel: 'ILS25C' })), 'RWY TRACK');

// --- who gets the go-around message (online = what App.jsx hands down: everyone online except me) ---
// Seats of Frankfurt: EDDF_APP (general), EDDF_N_APP / EDDF_S_APP (a pair), EDDF_A_APP (arrival, next to the general one)
const on = (...stations) => stations.map((station) => ({ station }));
const to = (runway, online, own) => resolveGoAroundTarget(runway, online, own);
// I am the general approach, nobody below, Center above: nobody to notify (the bug: it went to EDGG_N_CTR)
assert.equal(to('25C', on('EDGG_N_CTR'), 'EDDF_APP'), null);
assert.equal(to('07L', on('EDGG_N_CTR', 'EDGG_CTR'), 'EDDF_APP'), null);
// I am the general approach: the arrival, or a sector, gets it
assert.equal(to('25C', on('EDDF_A_APP', 'EDGG_N_CTR'), 'EDDF_APP'), 'EDDF_A_APP');
assert.equal(to('25C', on('EDDF_S_APP', 'EDGG_N_CTR'), 'EDDF_APP'), 'EDDF_S_APP');
assert.equal(to('25R', on('EDDF_N_APP'), 'EDDF_APP'), 'EDDF_N_APP');
// I am the arrival next to the general approach: the finals are mine
assert.equal(to('25C', on('EDDF_APP', 'EDGG_CTR'), 'EDDF_A_APP'), null);
// N+S pair: the half the runway belongs to; when I am it, or the other half is gone, nobody (never Center)
assert.equal(to('25C', on('EDDF_S_APP', 'EDGG_CTR'), 'EDDF_N_APP'), 'EDDF_S_APP');
assert.equal(to('25C', on('EDGG_CTR', 'EDGG_N_CTR'), 'EDDF_N_APP'), null);
assert.equal(to('25R', on('EDDF_S_APP', 'EDGG_CTR'), 'EDDF_N_APP'), null);
assert.equal(to('25C', on('EDDF_N_APP', 'EDGG_CTR'), 'EDDF_S_APP'), null);
assert.equal(to('07L', on('EDDF_N_APP', 'EDGG_CTR'), 'EDDF_S_APP'), null, 'no sector for 07L: I am the approach');
// Tower seat: sector, else arrival, else general approach, else Center chain, else nobody
assert.equal(to('25C', on('EDDF_S_APP', 'EDDF_APP'), 'EDDF_TWR'), 'EDDF_S_APP');
assert.equal(to('25C', on('EDDF_A_APP', 'EDDF_APP'), 'EDDF_TWR'), 'EDDF_A_APP');
assert.equal(to('25C', on('EDDF_APP', 'EDGG_CTR'), 'EDDF_TWR'), 'EDDF_APP');
assert.equal(to('25C', on('EDGG_CTR', 'EDGG_N_CTR'), 'EDDF_TWR'), 'EDGG_CTR');
assert.equal(to('25C', on(), 'EDDF_TWR'), null);
// #CONN not answered yet (own unknown): as before
assert.equal(to('25C', on('EDDF_APP'), null), 'EDDF_APP');
assert.equal(to('25C', on('EDGG_N_CTR'), undefined), 'EDGG_N_CTR');

console.log('eddfProcedures.check.mjs: SID ranking + initial climb + go-around runway ok');
