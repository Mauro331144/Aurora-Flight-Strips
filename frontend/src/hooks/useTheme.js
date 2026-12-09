import { useEffect, useState } from 'react';

const THEME_KEY = 'aurora-connector.theme';

// Dark is the app's default (see index.html - <html> ships with class="dark"
// already in the static markup, so the very first paint is correct with no
// flash of light-mode before React even mounts); this hook only needs to
// actively REMOVE that class for a returning user who previously chose
// light. Applied to document.documentElement (<html>), not some inner
// App.jsx wrapper - a large part of this app's popovers render via
// createPortal straight to document.body, outside App's own subtree, and
// still need to inherit the theme's CSS custom properties (see
// styles/index.css's :root.dark block).
export function useTheme() {
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      // Private-browsing/storage-disabled - the choice just won't persist across reloads.
    }
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
}
