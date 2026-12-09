import { settingsStore } from './store.js';

// This device's settings profile on the connector PC (backend/src/profiles.js): saved once by
// hand in the Team tab, from then on pushed again a moment after every change. The name that is
// "linked" is remembered here - typing a name links nothing, so a freshly installed app (all
// defaults) can never overwrite the saved profile before it has been loaded.
const KEY = 'aurora-connector.profileName';

export function getProfileName() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function setProfileName(name) {
  try {
    if (name) localStorage.setItem(KEY, name);
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the link just does not survive a reload
  }
}

// save(name, settings) -> promise (actions.saveProfile). Returns the function that stops it.
// The name is read when the timer fires, so unlinking in between cancels the push.
export function startAutosave(save, { store = settingsStore, delayMs = 2000, getName = getProfileName } = {}) {
  let timer;
  const unsubscribe = store.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const name = getName();
      if (name) save(name, store.get()).catch(() => {}); // best effort - the next change pushes again
    }, delayMs);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
