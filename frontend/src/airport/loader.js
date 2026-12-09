// Fetches the airport profile the connector serves (GET airport.json) before the app starts.
// The last answer is kept in localStorage, so an offline start (PWA from the home screen, connector not
// running yet) still shows the airport it showed last time. null = nothing known: the compiled-in default stays.
const CACHE_KEY = 'aurora-connector.airportProfile';

const valid = (p) => p && typeof p === 'object' && p.schema === 1 && typeof p.icao === 'string';

function readCache() {
  try {
    const p = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return valid(p) ? p : null;
  } catch {
    return null;
  }
}

// Same addressing as the socket (hooks/useAuroraSocket.js): in dev the connector listens on :4000 next to Vite;
// built, the page's own directory ("/" or "/s/<session>/" behind the relay) is the connector.
const base = import.meta.env.VITE_BACKEND_URL || (import.meta.env.PROD ? null : `http://${window.location.hostname}:4000`);
const url = base ? `${base}/airport.json` : new URL('airport.json', window.location.href).href;

export async function loadAirportProfile() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (res.ok) {
      const profile = await res.json();
      if (valid(profile)) {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(profile));
        } catch {
          // private mode / storage off: the next offline start just shows the compiled-in airport
        }
        return profile;
      }
    }
  } catch {
    // connector not reachable (yet) - fall through to the cache
  } finally {
    clearTimeout(timer);
  }
  return readCache();
}
