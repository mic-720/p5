// Mission Control messages: the written captions, and the rule for which server-confirmed events get one.
// All message text lives in MESSAGES. Game logic never contains message strings.
// There is no spoken voice: each event plays a sound and shows its caption.
import { playSound } from './sound.js';

export const MESSAGES = {
  start: 'Mission started. Collect the energy cores and reach the escape pod.',
  core: 'Energy core secured.',
  blocked: 'Warning. Route obstructed.',
  lowMoves: 'Warning. Energy reserves are running low.',
  won: 'Excellent work, astronaut. Extraction successful.',
  lost: 'Mission failed. Station evacuation unsuccessful.',
};

// Sound effect for each event. A blocked move's sound is played by collision.js, not here.
const SOUND = { start: 'start', core: 'core', won: 'won', lost: 'lost' };

const lowMovesWarned = new Set(); // one low-energy warning per mission

/**
 * Which events a server-confirmed change produced, in order. Only called with confirmed envelopes:
 * `before` is the last confirmed state and `after` is the new one. A blocked move has no `after` change.
 */
export function eventsFor(before, after, { created = false, blocked = false } = {}) {
  if (blocked) return ['blocked'];
  if (!after) return [];
  if (created) return ['start'];
  const events = [];
  const now = after.state;
  const prev = before?.state;
  if (!prev) return events;
  if (now.collected.length > prev.collected.length) events.push('core');
  if (now.status !== prev.status && now.status === 'won') events.push('won');
  if (now.status !== prev.status && now.status === 'lost') events.push('lost');
  if (now.status === 'playing' && now.movesRemaining <= 3 && !lowMovesWarned.has(after.sessionId)) {
    lowMovesWarned.add(after.sessionId);
    events.push('lowMoves');
  }
  return events;
}

/** Plays the sound for an event and shows its caption. The caption stays until the next event. */
export function announce(key, { captionElement } = {}) {
  const sound = SOUND[key];
  if (sound) playSound(sound);
  if (captionElement) {
    captionElement.hidden = false;
    captionElement.textContent = `Mission Control: ${MESSAGES[key]}`;
    captionElement.dataset.event = key;
  }
}
