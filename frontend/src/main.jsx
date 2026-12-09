import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { loadAirportProfile } from './airport/loader.js';
import { setAirportProfile } from './airport/profile.js';
import './styles/index.css';

// registerType: 'autoUpdate' (vite.config.js) only checks for a new service
// worker on navigation/reload - a tab left open for a whole ATC shift (the
// realistic case here, unlike a typical marketing site) would otherwise keep
// running whatever code was current when it was opened, even after the
// backend/exe behind it gets rebuilt and restarted with a real fix. This
// polls for an update every hour so a long-lived open tab still picks up a
// new build on its own instead of needing a manual reload.
registerSW({
  onRegistered(r) {
    if (!r) return;
    setInterval(() => r.update(), 60 * 60 * 1000);
  },
});

// The airport profile is read by many modules once, while they are evaluated - so it has to be known before the
// app is imported (hence the dynamic import). A new airport therefore means: reload the page.
(async () => {
  const profile = await loadAirportProfile();
  if (profile) setAirportProfile(profile);
  const { default: App } = await import('./App.jsx');
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
})();
