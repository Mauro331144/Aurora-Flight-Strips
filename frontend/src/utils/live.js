// Live altitude / ground speed of a strip: Aurora's own #TRPOS value (seconds
// old - refreshed with every position sweep) wins over the IVAO tracker's
// (30 s poll plus the tracker's own age, which is what made the display "zu
// träge"); the tracker only fills in for a strip Aurora has no value for.
// Aurora sends '' for a missing field - that is "unknown", never 0.
export function liveValue(auroraRaw, trackerValue) {
  const a = auroraRaw === '' || auroraRaw == null ? NaN : Number(auroraRaw);
  if (Number.isFinite(a)) return a;
  return Number.isFinite(trackerValue) ? trackerValue : null;
}
