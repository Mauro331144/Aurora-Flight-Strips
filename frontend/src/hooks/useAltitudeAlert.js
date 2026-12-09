import { useEffect, useRef, useState } from 'react';
import { createAltitudeAlert } from '../utils/altitudeAlert.js';

// A counter that goes up by one each time the aircraft comes within 1000 ft of its
// cleared altitude (utils/altitudeAlert.js) - the altitude field blinks when it
// changes. `enabled`: only strips this station has; any other leaves the detector
// reset, so a strip that becomes ours inside the band does not blink for a guess.
export function useAltitudeAlert(clearedFt, liveFt, enabled) {
  const detector = useRef(null);
  if (!detector.current) detector.current = createAltitudeAlert();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) {
      detector.current.reset();
      return;
    }
    if (detector.current.update(clearedFt, liveFt)) setCount((n) => n + 1);
  }, [clearedFt, liveFt, enabled]);
  return count;
}
