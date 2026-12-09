import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative asset paths: the same build works served by the connector itself at "/" and behind
  // the relay at "/s/<session>/" (backend/src/relay/broker.js).
  base: './',
  // Shown in the settings menu's diagnostics tab: which build the iPad really runs
  // (the PWA service worker can keep serving an older one).
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    tailwindcss(),
    // Native iOS Standalone-App-Feeling per the brief: this app was already
    // usable via "Add to Home Screen" through index.html's
    // apple-mobile-web-app-* meta tags alone (iOS doesn't require a full
    // manifest/service-worker for the no-Safari-chrome look) - this adds the
    // actual Web App Manifest (name/icons/theme for the install prompt and
    // splash) plus an auto-updating service worker on top of that.
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: { enabled: true },
      includeAssets: ['icon-source.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Aurora ATC',
        short_name: 'Aurora',
        display: 'standalone',
        // the session's own directory behind the relay - the Home Screen app opens that session
        start_url: './',
        scope: './',
        background_color: '#111827',
        theme_color: '#111827',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: {
    // host: true binds 0.0.0.0 so the iPad can reach this dev server over LAN
    host: true,
    port: 5173,
    // the airport profiles live in the project root (airports/), one level above this package
    fs: { allow: ['..'] },
  },
});
