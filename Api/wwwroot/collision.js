// Collision feedback: what the player sees and hears when the server refuses a move into a wall or a boundary.
// Called only after the server has answered ILLEGAL_ACTION. It never decides whether a move is legal and never changes state.
import { playSound } from './sound.js';

export const COOLDOWN_MS = 350;   // one reaction per burst of refused moves
export const NOTE_MS = 1100;      // how long the HUD note stays up
const STEPS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

let lastReaction = -Infinity;
let noteTimer = null;

/** The server's message names the cause: leaving the station is a boundary, anything else is an obstacle. */
export function kindFromMessage(message = '') {
  return /cannot leave/i.test(message) ? 'boundary' : 'obstacle';
}

/**
 * One reaction per rejected action: a sound, the 3D impact (flash, shake, recoil) and a HUD note.
 * Returns false when the cooldown suppressed it. `now` is injectable for tests.
 */
export function reportCollision({ direction, message, scene, note, now = performance.now() }) {
  if (now - lastReaction < COOLDOWN_MS) return false;
  lastReaction = now;
  const kind = kindFromMessage(message);
  const [dx, dy] = STEPS[direction] ?? [0, 0];
  playSound('impact');
  try { scene?.impact(dx, dy, kind); } catch { /* visual only */ }
  if (note) {
    note.hidden = false;
    note.textContent = kind === 'boundary' ? 'Boundary reached!' : 'Obstacle detected!';
    note.dataset.kind = kind;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note.hidden = true; }, NOTE_MS);
  }
  return true;
}

/** Test hook: forget the last reaction, so a test can start a fresh cooldown window. */
export function resetCollisionCooldown() {
  lastReaction = -Infinity;
}
