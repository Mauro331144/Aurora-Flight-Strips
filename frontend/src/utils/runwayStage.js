// LINEUP and TO (take-off clearance) share ONE button in the ground-status
// chain (GroundStatusRow) instead of a sixth button: each tap steps on through
// none -> LINEUP -> TO -> none, and the label always shows what has been
// granted. A direct take-off clearance without a line-up is two quick taps.
// Both stay plain local flags like the other steps; a strip cleared for
// take-off always carries `lineup` too, so "lined up" never has to be inferred
// from the TO flag.
export const runwayStage = (s) => (s.takeoff ? 'takeoff' : s.lineup ? 'lineup' : 'none');

// What a seat sees of that button. The seat that covers Tower works it
// ('edit'); APP/DEP follow the departure after the Tower's clearance: TO is
// shown read-only, but only once it has been granted (never LINEUP, never
// before). 'owner'/'follower' come from the top-down groups (constants/
// topDown.js), so an Approach seat that has absorbed an unstaffed Tower gets
// the real buttons.
export function runwayButtonView(stage, { owner, follower }) {
  if (owner) return 'edit';
  if (follower && stage === 'takeoff') return 'view';
  return null;
}

export function nextRunwayStagePatch(s) {
  switch (runwayStage(s)) {
    case 'none':
      return { lineup: true, takeoff: false };
    case 'lineup':
      return { lineup: true, takeoff: true };
    default:
      return { lineup: false, takeoff: false };
  }
}
