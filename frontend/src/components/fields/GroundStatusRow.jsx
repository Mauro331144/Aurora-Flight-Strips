import { roleGroupFor } from '../../constants/atcPositions.js';
import { isTaxiOutStand } from '../../constants/taxiOutStands.js';
import { runwayStage, nextRunwayStagePatch, runwayButtonView } from '../../utils/runwayStage.js';

import { t } from '../../i18n/index.js';
// Linear ground-handling workflow: Delivery grants clearance+startup, Apron
// sees startup read-only and grants pushback+taxi, Tower sees taxi read-only
// and grants lineup and take-off, APP/DEP see the take-off (TO) read-only once
// it is granted. This whole flow is local to this tool -
// Aurora has no native concept of it - and permission is enforced client-side
// only by hiding/disabling controls for the wrong role (no server-side auth;
// this is a trusted single-team LAN tool, not a multi-tenant system).
//
// The last step carries TWO clearances on one button (utils/runwayStage.js):
// tap steps LINEUP -> TO -> back, the label shows what has been granted. It
// keeps the key 'lineup' (and Tower's ownership) - a sixth button would have
// widened a row that already wraps.
const STEPS = [
  { key: 'clearance', label: 'IFR CLR', ownerGroup: 'delivery' },
  { key: 'startup', label: 'STARTUP', ownerGroup: 'delivery', readOnlyFor: 'apron' },
  { key: 'pushback', label: 'PUSH', ownerGroup: 'apron' },
  { key: 'taxi', label: 'TAXI', ownerGroup: 'apron', readOnlyFor: 'tower' },
  { key: 'lineup', label: 'LINEUP', ownerGroup: 'tower' },
];

const RUNWAY_TITLES = {
  none: t('Clear line up - tap again: take-off clearance (TO)'),
  lineup: t('Lined up - tap: take-off clearance given (TO)'),
  takeoff: t('Take-off cleared - tap: reset'),
};

// effectiveGroups: the set of role-groups this device's seat currently
// covers, including anything absorbed top-down from an unstaffed lower
// station (see constants/topDown.js) - "ownership" of a step is judged
// against this set, not a bare exact-match on atcPosition's own group,
// so e.g. Tower correctly gets PUSH/TAXI too when nobody's on Apron.
// onRunwayStep: the LINEUP/TO button's next stage as a local-field patch (it
// sets two flags at once, which onStepClick's single key/value can't
// express) - FlightStrip guards it (squawk warning / confirmation) before it
// is applied.
export default function GroundStatusRow({ strip, atcPosition, effectiveGroups, onStepClick, onRunwayStep }) {
  const myGroup = roleGroupFor(atcPosition);
  // Taxi-Out stands (third live-test round): aircraft roll forward under
  // their own power there, no pushback truck involved at all - the PUSH
  // step doesn't just become irrelevant to a role, it stops applying to the
  // strip itself, so this skips it outright rather than reusing the
  // role-relevance hide/disable below.
  const hidePushback = isTaxiOutStand(strip.gate);

  return (
    <>
      {STEPS.map((step) => {
        if (step.key === 'pushback' && hidePushback) return null;
        const isRunway = step.key === 'lineup';
        const stage = isRunway ? runwayStage(strip) : null;
        const active = isRunway ? stage !== 'none' : !!strip[step.key];
        const interactive = effectiveGroups.has(step.ownerGroup);
        // The runway button has its own visibility: APP/DEP follow it read-only,
        // but only from the take-off clearance on (utils/runwayStage.js).
        const relevantToMe = isRunway
          ? runwayButtonView(stage, { owner: interactive, follower: effectiveGroups.has('approach') }) !== null
          : interactive || (step.readOnlyFor && effectiveGroups.has(step.readOnlyFor));
        if (!relevantToMe && myGroup !== 'other') return null;

        // Pushback shows the actual BAA/facing grant right on the button
        // instead of a separate "PB ..." text next to it (fourth round) -
        // and every tap reopens the picker to (re-)grant, rather than the
        // other steps' plain on/off toggle: there's no meaningful "undo" for
        // "which BAA" the way there is for e.g. IFR CLR, only a correction,
        // which the picker itself already is.
        const isPushback = step.key === 'pushback';
        // TAXI carries the intersection the same way ("TAXI S2"); the roles that only watch the step see it too
        const label =
          isPushback && active && strip.pushbackDetail
            ? strip.pushbackDetail
            : step.key === 'taxi' && active && strip.taxiIntersection
            ? `${step.label} ${strip.taxiIntersection}`
            : stage === 'takeoff'
            ? 'TO'
            : step.label;

        function handleClick() {
          if (!interactive) return;
          if (isRunway) onRunwayStep(nextRunwayStagePatch(strip));
          else onStepClick(step.key, isPushback ? true : !active);
        }

        // TO is the last and most consequential grant: solid instead of the
        // tinted "granted" look, so it reads at a glance across a full board.
        // The runway button keeps one width across LINEUP/TO so the row never
        // reflows when it flips; the small "›TO" says a further tap grants it.
        return (
          <button
            key={step.key}
            disabled={!interactive}
            onClick={handleClick}
            title={
              !interactive
                ? t('View only - not your role')
                : isRunway
                ? RUNWAY_TITLES[stage]
                : step.key === 'taxi' && active
                ? t('Tap: set the intersection or cancel taxi')
                : undefined
            }
            className={`h-7 rounded-none border px-2 font-mono text-[11px] font-bold tracking-wide ${
              isRunway ? 'min-w-[5.5rem]' : ''
            } ${
              stage === 'takeoff'
                ? 'border-radar-green bg-radar-green-solid text-black'
                : active
                ? 'border-radar-green bg-radar-green/20 text-radar-green'
                : interactive
                ? 'border-radar-cyan text-radar-cyan active:bg-radar-cyan/10'
                : 'border-neutral-800 bg-radar-inset text-neutral-600'
            }`}
          >
            {label}
            {stage === 'lineup' && interactive && <span className="ml-1 text-[9px] font-normal opacity-70">›TO</span>}
          </button>
        );
      })}
    </>
  );
}
