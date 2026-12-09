// The setup wizard's working copy of an airport profile (components/airport/SetupWizard.jsx) and everything about it that
// is logic rather than layout: which values belong to which page, which of them were fetched automatically and still wait
// for a human, what "incomplete" means, and the repairs that keep a profile consistent when a seat or a runway goes.
// The server's sanitizer (backend/src/airportProfile.js) has the last word at saving; what is checked here only keeps
// the wizard from producing what that would refuse - and says on which page to look.
import { t } from '../i18n/index.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const uniq = (items) => [...new Set(items)];

// The wizard's pages. `keys` are the entries of meta.unverified (set by backend/src/airportAutofill.js) a page settles when
// the controller confirms it. A page that is not `required` can be skipped - the profile then counts as incomplete
// (meta.skipped) until somebody does it.
export const STEPS = [
  { id: 'airport', required: true, keys: ['timezone', 'transitionAltitudeFt', 'magneticDeclinationDeg'] },
  { id: 'runways', required: true, keys: ['runways.configs', 'runways.headings'] },
  { id: 'stations', required: true, keys: ['stationPrefixes'] },
  { id: 'seats', required: true, keys: ['seats'] },
  { id: 'details', required: false, keys: [] },
  { id: 'go-around', required: false, keys: [] },
  { id: 'vfr', required: false, keys: [] },
  { id: 'taxi', required: false, keys: [] },
  { id: 'sid-star', required: false, keys: [] },
  { id: 'stands', required: false, keys: [] },
  { id: 'gates', required: false, keys: [] },
];
const stepOf = (id) => STEPS.find((s) => s.id === id);

export const getIn = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
export function setIn(obj, path, value) {
  const [head, ...rest] = path.split('.');
  return { ...obj, [head]: rest.length ? setIn(obj?.[head] ?? {}, rest.join('.'), value) : value };
}

const unverifiedOf = (draft) => draft.meta?.unverified ?? [];
const skippedOf = (draft) => draft.meta?.skipped ?? [];

// { draft, baseline }: `fresh` = a profile the wizard has not seen yet (autofill, a blank start, a file) - everything
// that needs a human is open and the optional pages count as skipped; otherwise the profile's own meta says what is open.
// baseline = what the autofill delivered, to tell "fetched" from "changed by hand".
export function startDraft(profile, { fresh = false } = {}) {
  const draft = clone(profile);
  draft.meta = { source: 'manual', unverified: [], ...draft.meta };
  if (fresh) {
    draft.meta.unverified = uniq([...draft.meta.unverified, ...STEPS.flatMap((s) => s.keys)]);
    draft.meta.skipped = STEPS.filter((s) => !s.required).map((s) => s.id);
  }
  return { draft, baseline: fresh && profile.meta?.source === 'autofill' ? clone(profile) : null };
}

// Nothing open on this page: its values were confirmed and it was not skipped.
export const isDone = (draft, id) => !stepOf(id).keys.some((k) => unverifiedOf(draft).includes(k)) && !skippedOf(draft).includes(id);

// The controller looked at the page and goes on: its values count as checked.
export function confirm(draft, id) {
  const meta = { ...draft.meta, unverified: unverifiedOf(draft).filter((k) => !stepOf(id).keys.includes(k)) };
  const skipped = skippedOf(draft).filter((x) => x !== id);
  if (skipped.length) meta.skipped = skipped;
  else delete meta.skipped;
  return { ...draft, meta };
}

// An optional page left for later; the values stay as they are.
export function skip(draft, id) {
  if (stepOf(id).required) return draft;
  return { ...draft, meta: { ...draft.meta, skipped: uniq([...skippedOf(draft), id]) } };
}

// How a value stands: 'edited' (different from what the autofill delivered), 'check' (fetched or guessed, nobody
// confirmed it yet), 'auto' (fetched, taken as it is) or '' (typed in, nothing to say). `key` = its entry in meta.unverified.
export function mark({ draft, baseline }, path, key = path) {
  if (baseline && !same(getIn(draft, path), getIn(baseline, path))) return 'edited';
  if (unverifiedOf(draft).includes(key)) return 'check';
  return baseline ? 'auto' : '';
}

export const runwayNumber = (name) => String(name).slice(0, 2);
export const allRunways = (draft) => uniq((draft.runways?.configs ?? []).flatMap((c) => c.runways ?? []));
export const runwayNumbers = (draft) => uniq(allRunways(draft).map(runwayNumber)).sort();

const POSITION = /^[\p{L}\p{N}][\p{L}\p{N} .\-/]*$/u; // = seats.groups[].positions of the sanitizer
const TOKEN = /^[A-Z0-9_]{2,12}$/; // = seats.callsignRules[].end / has
export const positionsOf = (seats) => seats.groups.flatMap((g) => g.positions);

function positionProblem(seats, name, ignore = '') {
  if (!name || name.length > 24 || !POSITION.test(name)) return t('A seat name is letters, digits, spaces and . - / (up to 24).');
  if (name !== ignore && positionsOf(seats).includes(name)) return t('A seat name may only be used once.');
  return '';
}

// Each of these returns { seats } or { error } - the seats stay as they were when there is an error.
export function addPosition(seats, groupKey, rawName) {
  const name = String(rawName).trim();
  const error = positionProblem(seats, name);
  if (error) return { error };
  const group = seats.groups.find((g) => g.key === groupKey);
  if (group.positions.length >= 8) return { error: t('A group has at most 8 seats.') };
  return { seats: { ...seats, groups: seats.groups.map((g) => (g === group ? { ...g, positions: [...g.positions, name] } : g)) } };
}

// everywhere the seat is used: its group, the callsign rules, the approach columns
export function renamePosition(seats, from, rawTo) {
  const to = String(rawTo).trim();
  if (to === from) return { seats };
  const error = positionProblem(seats, to, from);
  if (error) return { error };
  const swap = (p) => (p === from ? to : p);
  return {
    seats: {
      groups: seats.groups.map((g) => ({ ...g, positions: g.positions.map(swap) })),
      callsignRules: seats.callsignRules.map((r) => ({ ...r, position: swap(r.position), ...(r.north ? { north: swap(r.north) } : {}), ...(r.south ? { south: swap(r.south) } : {}) })),
      approachColumns: Object.fromEntries(Object.entries(seats.approachColumns).map(([p, columns]) => [swap(p), columns])),
    },
  };
}

// A group keeps at least one seat. The rules that sent a callsign to this seat go with it (a rule only naming it as
// the north/south variant loses just that variant).
export function removePosition(seats, name) {
  const group = seats.groups.find((g) => g.positions.includes(name));
  if (!group || group.positions.length < 2) return { error: t('Every group needs at least one seat.') };
  const rules = seats.callsignRules
    .filter((r) => r.position !== name)
    .map(({ north, south, ...rule }) => ({ ...rule, ...(north && north !== name ? { north } : {}), ...(south && south !== name ? { south } : {}) }));
  const { [name]: removed, ...columns } = seats.approachColumns;
  return { seats: { groups: seats.groups.map((g) => (g === group ? { ...g, positions: g.positions.filter((p) => p !== name) } : g)), callsignRules: rules, approachColumns: columns } };
}

// "contains _GND _APR" / "ends with _DEL" as a rule; { error } when a word is no callsign part
export function makeRule({ kind, words, position }) {
  const tokens = uniq(String(words).toUpperCase().split(/[\s,;]+/).filter(Boolean));
  if (tokens.length === 0 || tokens.some((w) => !TOKEN.test(w))) return { error: t('Callsign parts are 2 to 12 letters, digits or _ (like _GND).') };
  if (kind === 'end') return tokens.length === 1 ? { rule: { end: tokens[0], position } } : { error: t('"Ends with" takes one callsign part.') };
  return tokens.length <= 4 ? { rule: { has: tokens, position } } : { error: t('At most 4 callsign parts.') };
}

export function setColumns(seats, position, columns) {
  const { [position]: removed, ...rest } = seats.approachColumns;
  return { ...seats, approachColumns: columns.length ? { ...rest, [position]: columns } : rest };
}

// What the profile lacks to be one, with the page to look at ({ step, text }). The sanitizer is stricter - this is what
// the wizard can say in plain words before it goes there.
export function problems(draft) {
  const found = [];
  const add = (step, text) => found.some((f) => f.text === text) || found.push({ step, text });
  if (!String(draft.name ?? '').trim()) add('airport', t('The airport needs a name.'));
  const { lat, lon } = draft.reference ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) add('airport', t('The airport position is missing.'));
  if (!Number.isFinite(draft.elevationFt)) add('airport', t('The elevation is missing.'));
  try {
    new Intl.DateTimeFormat('en', { timeZone: draft.timezone });
  } catch {
    add('airport', t('The time zone is not valid.'));
  }
  const configs = draft.runways?.configs ?? [];
  if (configs.length === 0) add('runways', t('Add at least one runway configuration.'));
  const ids = configs.map((c) => String(c.id ?? '').trim());
  if (ids.some((id) => !/^[A-Za-z0-9]{1,6}$/.test(id))) add('runways', t('Every configuration needs a short name (letters and digits, up to 6).'));
  if (new Set(ids).size !== ids.length) add('runways', t('Two configurations have the same name.'));
  for (const c of configs) {
    if (!c.runways?.length) add('runways', t('Configuration {id} has no runway.', { id: c.id || '?' }));
    if (c.centerRunway && !c.runways.includes(c.centerRunway)) add('runways', t('The centre runway of {id} is not one of its runways.', { id: c.id }));
  }
  return found;
}

// A server error names the field ("runways.configs[0].runways[1]: ...") - the page that owns it
export function stepOfError(message) {
  const field = String(message).split(':')[0];
  if (/^(icao|name|city|country|timezone|reference|elevationFt|magneticDeclinationDeg|transitionAltitudeFt|metarIcao)\b/.test(field)) return 'airport';
  if (/^runways\.(configs|defaultConfig|headings)/.test(field)) return 'runways';
  if (/^stationPrefixes/.test(field)) return 'stations';
  if (/^seats/.test(field)) return 'seats';
  if (/^procedures\./.test(field)) return 'sid-star';
  if (/^stands/.test(field)) return 'stands';
  if (/^gates/.test(field)) return 'gates';
  if (/^runways\./.test(field)) return 'details';
  if (/^goAround/.test(field)) return 'go-around';
  if (/^vfr/.test(field)) return 'vfr';
  if (/^(taxi|pushback|approachTypes)/.test(field)) return 'taxi';
  return null;
}

// What the shared library answered to a publish (backend/src/relay/library.js submit()) in a sentence for the controller.
export function describePublish(res) {
  if (!res?.ok) return t('Not shared: {error}', { error: res?.error ?? '?' });
  if (res.result === 'created') return t('Shared as a new airport (revision {revision}).', { revision: res.revision });
  if (res.result === 'updated') return t('The shared airport was updated (revision {revision}).', { revision: res.revision });
  if (res.result === 'unchanged') return t('The shared library already has exactly this airport.');
  if (res.result === 'pending') {
    return t('Shared. Part of it deletes or rebuilds something, so that part waits for the owner\'s approval. Until then everybody else keeps the previous version and you work with yours.');
  }
  return t('Not shared: {error}', { error: res.result ?? '?' });
}

// The profile the wizard hands to the server: the default configuration exists, go-around entries of a runway nobody
// has any more are dropped (the sanitizer would refuse them), an empty skipped list is no list.
export function finish(draft) {
  const out = clone(draft);
  const ids = (out.runways.configs ?? []).map((c) => c.id);
  if (!ids.includes(out.runways.defaultConfig)) out.runways.defaultConfig = ids[0] ?? '';
  const have = new Set(allRunways(out));
  for (const field of ['waypoints', 'sectors']) {
    if (out.goAround?.[field]) out.goAround[field] = Object.fromEntries(Object.entries(out.goAround[field]).filter(([runway]) => have.has(runway)));
  }
  if (!out.meta.skipped?.length) delete out.meta.skipped;
  return out;
}
