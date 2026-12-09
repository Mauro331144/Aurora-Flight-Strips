import { useState } from 'react';
import {
  unlockAudio,
  disableAudio,
  playDoubleChime,
  playPing,
  playDing,
  playBeep,
  playAggressiveTone,
  playSound,
} from '../audio/alertSounds.js';
import { useSetting, setSetting } from '../settings/store.js';

// Deliberately NOT persisted: an AudioContext never survives a page reload,
// so a remembered "on" from a previous visit would show the button lit while
// nothing actually plays until the user taps it again here.
//
// categories: a second, finer-grained gate on TOP of `enabled` (not instead
// of it - `enabled`/toggle() still exist and still matter, since unlockAudio
// must fire from inside a real tap for iOS to allow audio at all, and the
// header button remains the one true "everything off" switch). Each
// category is independently toggleable via Sound Management in the header
// (SoundSettingsMenu.jsx) and IS persisted - they live in the settings store
// now (sound.categories, carried over from the old localStorage key once),
// together with the master volume and the tone chosen per event
// (settings menu, tab WARNUNGEN & TON).
export function useAudioAlerts() {
  const [enabled, setEnabled] = useState(false);
  const categories = useSetting((s) => s.sound.categories);
  const sound = useSetting((s) => s.sound);

  function toggle() {
    if (enabled) {
      disableAudio();
      setEnabled(false);
    } else {
      unlockAudio();
      setEnabled(true);
    }
  }

  function setCategory(key, value) {
    setSetting(`sound.categories.${key}`, value);
  }

  return {
    enabled,
    toggle,
    categories,
    setCategory,
    // Raw tones, still exported for completeness/direct use if ever needed.
    playDoubleChime,
    playPing,
    playDing,
    playBeep,
    playAggressiveTone,
    // Category-gated call sites - what App.jsx actually calls per event, each
    // with the tone the controller picked for it.
    playEmergencyAlert: () => categories.emergency && playSound(sound.emergencySound),
    playCoordChime: () => categories.coord && playSound(sound.crossingSound),
    playCoordPing: () => categories.coord && playSound(sound.baylistSound),
    playTransferPing: () => categories.transfer && playSound(sound.transferSound),
  };
}
