import { useEffect, useRef } from 'react';

// Calls `fn` every `seconds` for as long as `active` is true (0 seconds = never):
// the "Wiederholen bis quittiert" alert tones (settings menu). The first tone
// stays the event-driven one; this only adds the repeats. `fn` is read through
// a ref, so a new closure each render (useAudioAlerts builds them anew) does
// not restart the timer.
export function useRepeatWhile(active, seconds, fn) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!active || !seconds) return undefined;
    const id = setInterval(() => fnRef.current(), seconds * 1000);
    return () => clearInterval(id);
  }, [active, seconds]);
}
