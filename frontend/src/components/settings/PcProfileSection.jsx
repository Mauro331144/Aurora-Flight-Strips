import { useCallback, useEffect, useState } from 'react';
import { Section } from './controls.jsx';
import { useSetting, settingsStore } from '../../settings/store.js';
import { getProfileName, setProfileName } from '../../settings/profileSync.js';
import { t, locale } from '../../i18n/index.js';

const BUTTON = 'h-9 border px-3 font-mono text-xs font-bold tracking-wide';
const stamp = (iso) => new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' });

// The settings of this device on the connector PC (backend/src/profiles.js). Saved by hand here once;
// while a name is linked, every change follows by itself (settings/profileSync.js, started in App.jsx).
// Loading a profile (new iPad, app removed from the Home Screen) links its name the same way.
export default function PcProfileSection({ actions }) {
  const settings = useSetting((s) => s);
  const [name, setName] = useState(getProfileName);
  const [linked, setLinked] = useState(getProfileName);
  const [profiles, setProfiles] = useState([]);
  const [message, setMessage] = useState('');

  const refresh = useCallback(() => actions.listProfiles().then(setProfiles, () => {}), [actions]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000); // an automatic push shows up in the list
    return () => clearInterval(timer);
  }, [refresh]);

  const link = (profile) => {
    setProfileName(profile);
    setLinked(profile);
    setName(profile);
  };
  const failed = (err) => setMessage(err.message);

  const save = () =>
    actions.saveProfile(name.trim(), settings).then((res) => {
      if (!res.ok) return setMessage(res.error);
      link(res.name);
      setMessage(t('Saved on the PC: {name}. Changes now follow automatically.', { name: res.name }));
      return refresh();
    }, failed);

  const load = (profile) =>
    actions.loadProfile(profile).then((res) => {
      if (!res.ok) return setMessage(res.error);
      settingsStore.replace(res.settings); // sanitized by the store
      link(res.name);
      return setMessage(t('Profile loaded: {name}. Changes now follow automatically.', { name: res.name }));
    }, failed);

  return (
    <Section
      title={t('PROFILE ON THE PC')}
      hint={t('The settings of this iPad are also kept on the connector PC (file aurora-connector-profiles.json next to the exe) and are not lost when the app is deleted from the Home Screen. After the first save, changes follow automatically. New iPad or app reinstalled: tap the profile below. One name belongs to one iPad - otherwise two devices overwrite each other.')}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="h-9 min-w-0 flex-1 basis-40 border border-radar-line bg-radar-inset px-2 font-mono text-xs text-neutral-200 focus:border-radar-cyan focus:outline-none"
          placeholder={t('Name, e.g. Tower iPad')}
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button
          disabled={!name.trim()}
          className={`${BUTTON} ${name.trim() ? 'border-radar-green text-radar-green active:bg-radar-green/10' : 'border-neutral-800 text-neutral-700'}`}
          onClick={save}
        >
          {t('SAVE TO PC')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        {linked ? (
          <>
            <span className="text-radar-green">{t('Automatic backup active: {name}', { name: linked })}</span>
            <button
              className={`${BUTTON} border-radar-line text-neutral-400 active:bg-radar-line`}
              onClick={() => {
                link('');
                setMessage(t('Automatic backup switched off.'));
              }}
            >
              {t('OFF')}
            </button>
          </>
        ) : (
          <span className="text-neutral-500">{t('Automatic backup off.')}</span>
        )}
      </div>

      <div className="flex flex-col gap-1">
        {profiles.length === 0 && <span className="font-mono text-[11px] text-neutral-500">{t('No profile on the PC yet.')}</span>}
        {profiles.map((p) => (
          <div key={p.name} className="flex items-center justify-between gap-2 border border-radar-line px-2 py-1">
            <span className="min-w-0 flex-1 font-mono text-xs text-neutral-200">
              {p.name}
              <span className="ml-2 text-[11px] text-neutral-500">{t('saved {time}', { time: stamp(p.savedAt) })}</span>
            </span>
            <button className={`${BUTTON} flex-shrink-0 border-radar-amber text-radar-amber active:bg-radar-amber/10`} onClick={() => load(p.name)}>
              {t('LOAD')}
            </button>
          </div>
        ))}
      </div>
      {message && <span className="font-mono text-xs text-neutral-300">{message}</span>}
    </Section>
  );
}
