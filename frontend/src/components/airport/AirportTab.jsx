import { useState } from 'react';
import { Section } from '../settings/controls.jsx';
import { Button, Note, Row, TextBox } from './ui.jsx';
import SetupWizard from './SetupWizard.jsx';
import { airport } from '../../airport/profile.js';
import { allRunways, startDraft } from '../../airport/draft.js';
import { t } from '../../i18n/index.js';

// Settings tab "Airport": which airport the connector works for, the way to another one - one that comes with the tool,
// one somebody else already set up (the shared library on the relay) or a new setup with the wizard - and the airport
// as a file. Nothing is asked of the relay before somebody looks an airport up.
const failed = (err) => ({ ok: false, error: err.message });

// what the library says about a record: who, which revision, how far it is
function sharedLine(record) {
  const { unverified, skipped } = record.profile.meta;
  return [
    record.status === 'verified' ? t('Checked by the owner of the tool.') : t('Community profile - not checked by the owner of the tool.'),
    t('Revision {revision} by {who}.', { revision: record.revision, who: record.contributor || t('anonymous') }),
    unverified.length ? t('Unchecked values: {count}.', { count: unverified.length }) : '',
    skipped?.length ? t('The setup is not finished.') : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export default function AirportTab({ actions }) {
  const current = airport();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(null); // what the three places know about the code typed
  const [wizard, setWizard] = useState(null); // { draft, baseline } while the setup wizard is open
  const [message, setMessage] = useState({ area: '', text: '', bad: false });
  const [confirmReset, setConfirmReset] = useState(false);
  const say = (area, text, bad = false) => setMessage({ area, text, bad });
  const shown = (area) => message.area === area && message.text !== '' && <Note tone={message.bad ? 'bad' : 'plain'}>{message.text}</Note>;
  const begin = (profile, fresh) => setWizard(startDraft(profile, { fresh }));

  // the connector tells every device to reload once it has taken the airport (airport:changed)
  async function take(area, run) {
    say(area, '');
    try {
      const res = await run();
      say(area, res.ok ? t('Saved - the page reloads.') : res.error, !res.ok);
    } catch (err) {
      say(area, err.message, true);
    }
  }

  async function lookUp() {
    const icao = code.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(icao)) {
      say('chooser', t('An ICAO code has four letters, e.g. EDDM.'), true);
      return;
    }
    setBusy(true);
    setFound(null);
    say('chooser', '');
    const [shipped, shared, auto] = await Promise.all([
      actions.airportLibrary().catch(() => []),
      actions.sharedAirport(icao).catch(failed),
      actions.autofillAirport(icao).catch(failed),
    ]);
    setFound({ icao, shipped: shipped.find((a) => a.icao === icao), shared, auto });
    setBusy(false);
  }

  // an airport the list does not know: the same wizard, nothing filled in
  async function startEmpty(icao) {
    try {
      const res = await actions.autofillAirport(icao, true);
      if (res.ok) begin(res.profile, true);
      else say('chooser', res.error, true);
    } catch (err) {
      say('chooser', err.message, true);
    }
  }

  function exportFile() {
    try {
      const profile = { ...current };
      delete profile.rev; // the connector's own revision mark, not part of the airport
      const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 1)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${current.icao}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say('file', t('Saved: {file}', { file: `${current.icao}.json` }));
    } catch {
      say('file', t('Saving is not possible here.'), true);
    }
  }

  // the connector checks and completes the file like any profile; the wizard then shows what is in it
  async function importFile(file) {
    let raw;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      say('file', t('That is not a readable airport file.'), true);
      return;
    }
    try {
      const checked = await actions.checkAirport(raw);
      if (checked.ok) begin(checked.profile, true);
      else say('file', checked.error, true);
    } catch (err) {
      say('file', err.message, true);
    }
  }

  const unchecked = current.meta?.unverified?.length ?? 0;
  const record = found?.shared.ok ? found.shared.record : null;
  // revision 0 is the shipped profile again, which is listed on its own
  const sharedRecord = record && record.revision > 0 ? record : null;
  const nobody = found && !found.shipped && !sharedRecord;

  return (
    <>
      <Section title={t('THIS AIRPORT')}>
        <Row label={`${current.icao} · ${current.name}`} hint={[current.city, current.country].filter(Boolean).join(', ')}>
          <Button onClick={() => begin(current, false)}>{t('REVIEW SETUP')}</Button>
        </Row>
        {unchecked > 0 && <Note tone="warn">{t('Unchecked values: {count}. They were fetched or guessed and nobody has looked at them yet - the setup shows them.', { count: unchecked })}</Note>}
        {current.meta?.skipped?.length > 0 && <Note tone="warn">{t('The setup of this airport is not finished: some optional pages were skipped.')}</Note>}
      </Section>

      <Section
        title={t('CHOOSE ANOTHER AIRPORT')}
        hint={t('Type the ICAO code. The tool looks for an airport that comes with it, then for one that somebody already set up in the shared library, and otherwise fetches what public airport data knows and guides you through the rest.')}
      >
        <div className="flex flex-wrap items-center gap-2">
          <TextBox
            value={code}
            onChange={(value) => {
              setCode(value);
              setFound(null);
            }}
            max={4}
            upper
            width="w-28"
            placeholder="EDDM"
            onKeyDown={(e) => e.key === 'Enter' && !busy && lookUp()}
          />
          <Button disabled={busy || code.trim().length !== 4} onClick={lookUp}>
            {busy ? t('LOOKING ...') : t('LOOK UP')}
          </Button>
        </div>
        {found?.icao === current.icao && <Note>{t('This is the airport the connector works for now.')}</Note>}
        {found && !found.shared.ok && (
          <Note tone="warn">{t('The shared library could not be asked ({error}). Airports other controllers set up are not shown - you can still set this one up yourself.', { error: found.shared.error })}</Note>
        )}
        {found?.shipped && (
          <Row label={`${found.shipped.name} (${found.icao})`} hint={t('Comes with the tool and has been checked.')}>
            <Button kind="go" onClick={() => take('chooser', () => actions.useAirport(found.icao))}>
              {t('USE')}
            </Button>
          </Row>
        )}
        {sharedRecord && (
          <Row label={`${sharedRecord.profile.name} (${found.icao})`} hint={sharedLine(sharedRecord)}>
            <span className="flex flex-wrap gap-2">
              <Button kind="go" onClick={() => take('chooser', () => actions.useSharedAirport(found.icao))}>
                {t('USE')}
              </Button>
              <Button onClick={() => begin(sharedRecord.profile, false)}>{t('REVIEW & IMPROVE')}</Button>
            </span>
          </Row>
        )}
        {nobody && found.auto.ok && (
          <Row
            label={`${found.auto.profile.name} (${found.icao})`}
            hint={t('Nobody has set up this airport yet. Public airport data knows: {place}, runways {runways}.', {
              place: [found.auto.profile.city, found.auto.profile.country].filter(Boolean).join(', ') || '?',
              runways: allRunways(found.auto.profile).join(' ') || '?',
            })}
          >
            <Button kind="go" onClick={() => begin(found.auto.profile, true)}>
              {t('START SETUP')}
            </Button>
          </Row>
        )}
        {nobody && !found.auto.ok && (
          <Row label={found.icao} hint={`${found.auto.error}.`}>
            <Button kind="go" onClick={() => startEmpty(found.icao)}>
              {t('START WITH AN EMPTY SETUP')}
            </Button>
          </Row>
        )}
        {shown('chooser')}
      </Section>

      <Section
        title={t('AIRPORT FILE')}
        hint={t('The airport as a file - to give it to somebody or to load one you got. A loaded file goes through the setup first, so you can look it over.')}
      >
        <div className="flex flex-wrap gap-2">
          <Button onClick={exportFile}>{t('SAVE AS FILE')}</Button>
          <label className="flex h-9 cursor-pointer items-center border border-radar-amber px-3 font-mono text-xs font-bold tracking-wide text-radar-amber active:bg-radar-amber/10">
            {t('LOAD FILE')}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) importFile(file);
              }}
            />
          </label>
        </div>
        {shown('file')}
      </Section>

      <Section title={t('SHIPPED DEFAULT')} hint={t('Switches this connector back to Frankfurt (EDDF), the airport that comes with the tool.')}>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            kind={confirmReset ? 'danger' : 'quiet'}
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              setConfirmReset(false);
              take('reset', actions.resetAirport);
            }}
          >
            {confirmReset ? t('REALLY SWITCH BACK?') : t('BACK TO EDDF')}
          </Button>
          {confirmReset && (
            <Button kind="quiet" onClick={() => setConfirmReset(false)}>
              {t('CANCEL')}
            </Button>
          )}
        </div>
        {shown('reset')}
      </Section>

      {wizard && <SetupWizard initial={wizard} actions={actions} onClose={() => setWizard(null)} />}
    </>
  );
}
