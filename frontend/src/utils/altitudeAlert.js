// 1000 ft before the cleared altitude is reached, the altitude field blinks yellow
// (five times - components/fields/FlightLevelPicker.jsx, styles/index.css).
//
// The cleared altitude is the strip's altitude label: whole hundreds of feet (70 =
// FL070 = 7000 ft); Aurora's codes -1/-2/-3 (APP, LND, GA) and an empty label are no
// altitude. The live altitude is in plain feet (utils/live.js).
export const ALERT_DISTANCE_FT = 1000;
// Back out of the band by this much and the alert is armed again - the aircraft's
// altitude jitters, one crossing must not blink twice.
export const REARM_DISTANCE_FT = 1100;

export function clearedAltitudeFt(label) {
  if (label === '' || label == null) return null;
  const hundreds = Number(label);
  return Number.isFinite(hundreds) && hundreds >= 0 ? hundreds * 100 : null;
}

// One per strip. `update(clearedFt, liveFt)` is called with every new value and says
// true exactly when the aircraft has just come within 1000 ft of its cleared
// altitude from further away - climbing or descending, no matter which. It stays
// quiet when
//   - the aircraft was already inside the band when it first showed up or when the
//     clearance changed (a 1000-ft step of a level aircraft never leaves the band:
//     there is no "1000 ft before"),
//   - it already blinked for this approach (until the aircraft is back out by 1100 ft
//     or the clearance changes),
//   - either value is unknown (a clearance that is taken away, or an aircraft whose
//     altitude is not known, disarms it).
export function createAltitudeAlert() {
  let cleared = null;
  let armed = false;
  return {
    update(clearedFt, liveFt) {
      if (clearedFt == null || liveFt == null || !Number.isFinite(Number(liveFt))) {
        cleared = clearedFt;
        armed = false;
        return false;
      }
      const distance = Math.abs(clearedFt - Number(liveFt));
      if (clearedFt !== cleared) {
        cleared = clearedFt;
        armed = distance > ALERT_DISTANCE_FT;
        return false;
      }
      if (distance > REARM_DISTANCE_FT) armed = true;
      if (armed && distance <= ALERT_DISTANCE_FT) {
        armed = false;
        return true;
      }
      return false;
    },
    reset() {
      cleared = null;
      armed = false;
    },
  };
}
