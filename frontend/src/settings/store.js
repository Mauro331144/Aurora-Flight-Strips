import { useSyncExternalStore } from 'react';
import { sanitize, sectionDefaults } from './schema.js';
import { setMasterVolume } from '../audio/alertSounds.js';
import { minTopInset, isIosStandalone, measureSafeTop } from '../utils/safeArea.js';
import { language } from '../i18n/index.js';

const KEY = 'aurora-connector.settings';
const LEGACY_SOUND_KEY = 'aurora-connector.soundCategories'; // before the settings menu existed

// Branches that did not change keep their old reference - a component that
// selects `s.quick.speedPresets` is then not re-rendered by an unrelated
// switch (sanitize() builds a fresh tree every time).
function reuse(prev, next) {
  if (prev === next) return prev;
  if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
  if (prev && next && typeof next === 'object' && !Array.isArray(next)) {
    return Object.fromEntries(Object.entries(next).map(([k, v]) => [k, reuse(prev[k], v)]));
  }
  return next;
}

const setIn = (obj, path, value) => {
  const [head, ...rest] = path.split('.');
  return { ...obj, [head]: rest.length ? setIn(obj[head] ?? {}, rest.join('.'), value) : value };
};

// storage: anything with getItem/setItem (localStorage in the app, a fake in
// the checks). onApply runs after every change - the side effects that are not
// React state (colour attributes on <html>, the master volume).
export function createSettingsStore(storage, onApply = () => {}) {
  const listeners = new Set();
  const read = (key) => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };

  function load() {
    const saved = read(KEY);
    if (saved) {
      try {
        return sanitize(JSON.parse(saved));
      } catch {
        return sanitize({});
      }
    }
    // First start with the menu: carry the old per-category sound switches over.
    try {
      const legacy = JSON.parse(read(LEGACY_SOUND_KEY) || 'null');
      return sanitize(legacy && typeof legacy === 'object' ? { sound: { categories: legacy } } : {});
    } catch {
      return sanitize({});
    }
  }

  let state = load();

  function commit(next) {
    const clean = reuse(state, sanitize(next));
    if (clean === state) return;
    state = clean;
    try {
      storage?.setItem(KEY, JSON.stringify(state));
    } catch {
      // Private browsing / storage disabled - the choice just won't persist across reloads.
    }
    onApply(state);
    listeners.forEach((l) => l());
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // set('view.columns', 'both')
    set: (path, value) => commit(setIn(state, path, value)),
    // replace everything (profile import)
    replace: (next) => commit(next),
    // one top-level section back to its defaults ("view", "sound", ...)
    resetSection: (section) => commit({ ...state, [section]: sectionDefaults(section) }),
    resetAll: () => commit({}),
    apply: () => onApply(state),
  };
}

// The space the page keeps free at the top (--top-inset, styles/index.css): set as
// a FINISHED pixel value - the larger of what the device reports as
// env(safe-area-inset-top) (measured, utils/safeArea.js) and the minimum - instead
// of leaving the arithmetic to the stylesheet's max(env(), var()), which did
// nothing on the controller's iPad. The inline value on <html> beats that rule.
function applyTopInset(s) {
  const root = document.documentElement;
  const min = minTopInset(s.view.topInset, isIosStandalone());
  root.style.setProperty('--min-top', `${min}px`);
  root.style.setProperty('--top-inset', `${Math.max(measureSafeTop(), min)}px`);
}

// Colour options are CSS (styles/index.css reads these attributes on <html>),
// the volume is a module-level multiplier of the tone generator.
export function applyEffects(s) {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.contrast = s.colors.contrast;
    root.dataset.palette = s.colors.palette;
    applyTopInset(s);
  }
  setMasterVolume(s.sound.volume / 100);
}

function browserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const settingsStore = createSettingsStore(browserStorage(), applyEffects);
settingsStore.apply();

// What the device reports as safe area changes with the orientation and the window
// size - the top inset follows.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const follow = () => applyTopInset(settingsStore.get());
  window.addEventListener('resize', follow);
  window.addEventListener('orientationchange', follow);
  // The language is read once when the page loads (i18n/index.js): a different choice - from the menu, a profile
  // import or "reset tab" - takes effect with a reload. Without storage the reload comes back as English, no loop.
  settingsStore.subscribe(() => {
    if (settingsStore.get().view.language !== language) window.location.reload();
  });
}

// const columns = useSetting((s) => s.view.columns) - re-renders only when the
// selected value changes.
export function useSetting(selector) {
  return useSyncExternalStore(settingsStore.subscribe, () => selector(settingsStore.get()));
}

export const getSettings = () => settingsStore.get();
export const setSetting = (path, value) => settingsStore.set(path, value);
