// Sound effects, synthesised in the browser with the Web Audio API. No audio files, no licences.
// Sounds only play for events the server has confirmed (see app.js). The game never waits for audio:
// if Web Audio is missing or blocked, every function here does nothing and the game still plays.

const SETTINGS_KEY = 'ate.audio';
const DEFAULTS = { master: 70, sfx: 80, muted: false };

/** Preferences live in this browser only. They never reach the server and never change game state. */
export function loadAudioSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    return { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveAudioSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage blocked: settings last for this page only */ }
}

// Each effect is a short list of tones: [startSeconds, durationSeconds, frequencyHz, waveform, level, endHz?].
const EFFECTS = {
  move: [[0, 0.05, 420, 'sine', 0.10, 520]],
  impact: [[0, 0.13, 240, 'sawtooth', 0.12, 70], [0, 0.035, 1900, 'square', 0.05, 500]],
  core: [[0, 0.07, 660, 'triangle', 0.14], [0.07, 0.07, 880, 'triangle', 0.14], [0.14, 0.14, 1320, 'triangle', 0.14]],
  start: [[0, 0.15, 520, 'sine', 0.12, 780]],
  won: [[0, 0.10, 523, 'triangle', 0.15], [0.10, 0.10, 659, 'triangle', 0.15], [0.20, 0.10, 784, 'triangle', 0.15], [0.30, 0.30, 1046, 'triangle', 0.16]],
  lost: [[0, 0.60, 330, 'sawtooth', 0.08, 165]],
};

let context = null;   // created on the first user gesture (browsers block audio before that)
let master = null;
let settings = loadAudioSettings();
let count = 0;

/** Call on a user gesture (click or key). Creates the audio context the first time. */
export function unlockAudio() {
  if (context) { if (context.state === 'suspended') context.resume(); return; }
  const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Ctor) return; // no Web Audio: effects are silently skipped
  try {
    context = new Ctor();
    master = context.createGain();
    master.connect(context.destination);
    applyVolume();
  } catch {
    context = null;
  }
}

function applyVolume() {
  if (!master) return;
  const level = settings.muted ? 0 : (settings.master / 100) * (settings.sfx / 100);
  master.gain.value = level;
}

export function setAudioSettings(next) {
  settings = { ...settings, ...next };
  saveAudioSettings(settings);
  applyVolume();
}

export function getAudioSettings() {
  return { ...settings };
}

/** Plays one named effect. Unknown names and unavailable audio are ignored. */
export function playSound(name) {
  const tones = EFFECTS[name];
  if (!tones) return;
  // Counted even when silent, so tests and the page can see which event fired.
  count += 1;
  document.body.dataset.sfxCount = String(count);
  document.body.dataset.lastSfx = name;
  // "Audible" means the sound would be heard: audio is unlocked, running, and not muted or at zero volume.
  const audible = !!context && !!master && context.state === 'running' && !settings.muted && settings.master * settings.sfx > 0;
  document.body.dataset.sfxAudible = audible ? '1' : '0';
  if (!audible) return;
  const now = context.currentTime;
  for (const [start, length, frequency, wave, level, endHz] of tones) {
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(frequency, now + start);
      if (endHz) osc.frequency.linearRampToValueAtTime(endHz, now + start + length);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(level, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      osc.connect(gain).connect(master);
      osc.start(now + start);
      osc.stop(now + start + length + 0.02);
    } catch {
      return; // a failed tone must never interrupt the game
    }
  }
}
