
import { t } from '../i18n/index.js';
// Web Audio oscillator-synthesized alert tones - no external audio files, so
// there's nothing to fetch/license/ship. iOS Safari (the iPad's actual
// browser) suspends any AudioContext until a real user gesture resumes it,
// hence the explicit unlock() the header's Sound On/Off button calls.
//
// Of the five alert types the brief asks for, only two currently have a real
// Aurora-derived trigger wired up (see FlightStrip.jsx/InboundOutboundBoard.jsx):
// REQ CROSS (double chime) and an incoming Baylist request (ping). The other
// three - incoming text message, IDENT, STCA - have no synthesizer call site
// wired up, because Aurora's 3rd-party protocol has no data source for any of
// them: it is poll/response only with no push events, so this connector never
// receives inbound messages the way native Aurora does; and IDENT/STCA are
// native-radar-internal events with no documented 3rd-party field at all. The
// tone functions below are implemented and exported regardless, so wiring
// them up is a one-line call the moment such a data source exists - see
// README known limitations.
let ctx = null;
let enabled = false;
// Settings menu "Lautstärke": 1 = the tones' original level, 0 = silent, 2 = twice as loud.
let masterVolume = 1;

export function setMasterVolume(volume) {
  masterVolume = Math.max(0, Math.min(2, volume));
}

export function isAudioEnabled() {
  return enabled;
}

// Must be called from inside a real click/tap handler (the header button) -
// creating/resuming the AudioContext from anywhere else silently fails on iOS.
export function unlockAudio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  enabled = true;
  // Inaudible blip, purely to satisfy the "resume happened inside a gesture" rule.
  playTone({ freq: 1, duration: 0.01, gain: 0 });
  return enabled;
}

export function disableAudio() {
  enabled = false;
}

function playTone({ freq, duration, gain = 0.2, type = 'sine', delay = 0, glideTo = null }) {
  if (!enabled || !ctx || masterVolume === 0) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (glideTo) osc.frequency.linearRampToValueAtTime(glideTo, start + duration);
  amp.gain.setValueAtTime(gain * masterVolume, start);
  amp.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

// Incoming text message (no current data source - see file header).
export function playDing() {
  playTone({ freq: 1300, duration: 0.18, type: 'sine' });
}

// REQ CROSS - Apron -> Tower crossing request. Wired: CrossingPointControl's
// "requested" status, see FlightStrip.jsx.
export function playDoubleChime() {
  playTone({ freq: 880, duration: 0.15 });
  playTone({ freq: 1175, duration: 0.2, delay: 0.18 });
}

// Baylist request arriving for my station. Wired: baylist state in
// InboundOutboundBoard.jsx / App.jsx.
export function playPing() {
  playTone({ freq: 1600, duration: 0.12, type: 'triangle' });
}

// IDENT (no current data source - see file header).
export function playBeep() {
  playTone({ freq: 1000, duration: 0.25, type: 'square', gain: 0.15 });
}

// STCA / collision alert (no current data source - see file header).
export function playAggressiveTone() {
  for (let i = 0; i < 4; i += 1) {
    playTone({ freq: 500, duration: 0.12, type: 'sawtooth', gain: 0.3, delay: i * 0.15, glideTo: 900 });
  }
}

// The five tones by the name the settings menu stores (an alert event's sound
// is chosen there). Labels are what the menu shows.
export const SOUNDS = {
  alarm: { label: 'Alarm', play: playAggressiveTone },
  chime: { label: t('Double chime'), play: playDoubleChime },
  ping: { label: 'Ping', play: playPing },
  ding: { label: 'Ding', play: playDing },
  beep: { label: t('Beep'), play: playBeep },
};

export function playSound(name) {
  (SOUNDS[name] || SOUNDS.ding).play();
}
