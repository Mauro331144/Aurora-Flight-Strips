// The levels behind the flight level picker's numeric top-level petals. The petals'
// small caption is BUILT from these (rangeCaption), so what a petal says it holds and
// what its ring holds cannot drift apart - the TOP petal used to say "FL400–660" while
// its ring holds every 20th level only.
import { t } from '../i18n/index.js';

function range(start, end, step) {
  const out = [];
  for (let v = start; v <= end; v += step) out.push(v);
  return out;
}

// FL010 is left out on purpose - not a usable low-level clearance at EDDF in practice.
export const PETAL_OPTIONS = {
  low: range(20, 90, 10),
  mid: range(100, 190, 10),
  high1: range(200, 290, 10),
  high2: range(300, 390, 10),
  top: range(400, 660, 20), // 27 wedges at 10 would be too thin to tap
};

const pad = (n) => String(n).padStart(3, '0');

// "FL020–090"; a step other than 10 is named ("FL400–660 · step 20").
export function rangeCaption(levels) {
  const step = levels.length > 1 ? levels[1] - levels[0] : 10;
  return `FL${pad(levels[0])}–${pad(levels[levels.length - 1])}${step === 10 ? '' : ` · ${t('step {step}', { step })}`}`;
}
