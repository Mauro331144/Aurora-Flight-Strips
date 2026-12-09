// Interface language. The English text IS the source: t('Runway') returns it as written; for a controller who chose
// German the dictionary (de.js, keyed by that English text) is asked first and the English text stays the fallback -
// a text nobody translated yet shows in English instead of breaking. {name} in a text is replaced by values.name.
//
// The language is read ONCE, when this module is evaluated (the choice is the setting view.language, kept in
// localStorage next to all other settings): t() therefore also works in constants at module level, and a changed
// choice takes effect with a page reload (settings/store.js reloads). Default: English, also on a German iPad.
import { DE } from './de.js';

const SETTINGS_KEY = 'aurora-connector.settings'; // = settings/store.js

function storedLanguage() {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(SETTINGS_KEY) : null;
    return JSON.parse(saved || 'null')?.view?.language === 'de' ? 'de' : 'en';
  } catch {
    return 'en'; // no storage (private mode), or a broken value: the default
  }
}

// dictionary: { 'English text': 'Deutscher Text' } - a parameter of its own so the check can try it without a page
export function createTranslator(lang, dictionary = DE) {
  return (text, values) => {
    const known = lang === 'de' && Object.hasOwn(dictionary, text) ? dictionary[text] : text;
    return values ? known.replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(values, key) ? String(values[key]) : whole)) : known;
  };
}

export const language = storedLanguage();
export const t = createTranslator(language);
// For dates and numbers (toLocaleString): follows the interface language, not the device's.
export const locale = language === 'de' ? 'de-DE' : 'en-GB';

if (typeof document !== 'undefined') document.documentElement.lang = language;
