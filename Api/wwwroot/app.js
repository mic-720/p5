// Supplied page logic: renders confirmed state only. Busy/error is UI state, separate from
// the game's playing/won/lost status. No automatic state-changing retries.
import { getBoard, createSession, loadSession, sendAction, requestHint } from './client.js';
import { unlockAudio, playSound, getAudioSettings, setAudioSettings } from './sound.js';
import { eventsFor, announce } from './mission-control.js';
import { drawMinimap } from './minimap.js';
import { reportCollision } from './collision.js';

const $ = (selector) => document.querySelector(selector);
let board = null;
let confirmed = null; // the last envelope the server confirmed

// E2: boards are cached by ID; each session shows the board its envelope names.
const boards = {};
async function boardFor(id) {
  if (!boards[id]) boards[id] = await getBoard(id);
  return boards[id];
}

// G4: the 3D station view. Loaded on its own, so a failure to load Three.js or WebGL leaves the 2D map working.
let scene3d = null;
import('./scene3d.js')
  .then(({ initScene }) => { scene3d = initScene($('#scene3d')); $('#toggle-2d').hidden = false; render(); })
  .catch(() => {
    $('#scene3d').hidden = true;
    $('#scene-note').hidden = false;
    $('#board').hidden = false; // without WebGL the 2D map is the only view
  });

// Mode bar: each mode sets the board selector and starts a new mission on it.
function syncModeCards() {
  for (const card of document.querySelectorAll('[data-mode]')) {
    card.setAttribute('aria-pressed', String(card.dataset.mode === $('#board-select').value));
  }
}
for (const card of document.querySelectorAll('[data-mode]')) {
  card.addEventListener('click', () => {
    $('#board-select').value = card.dataset.mode;
    syncModeCards();
    $('#new-game').click();
  });
}
$('#board-select').addEventListener('change', syncModeCards);
syncModeCards();

// The 2D map is an optional view beside nothing: it opens only on request (or when WebGL is missing).
$('#toggle-2d').addEventListener('click', () => {
  const grid = $('#board');
  grid.hidden = !grid.hidden;
  $('#toggle-2d').textContent = grid.hidden ? 'Show 2D map' : 'Hide 2D map';
});

// G2: remember only the session ID in this browser, so a reload can reload the server's state.
// The game state itself is never stored in the browser; the server stays authoritative.
const SESSION_KEY = 'ate.sessionId';
function rememberSessionId(id) {
  try { localStorage.setItem(SESSION_KEY, id); } catch { /* storage may be blocked; reload recovery is then off */ }
}
function forgetSessionId() {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* nothing to clear */ }
}
function savedSessionId() {
  try { return localStorage.getItem(SESSION_KEY); } catch { return null; }
}

// G3: pixel-art sprites for the space theme. Each character is one pixel; the palette maps it to
// a colour. The sprites are constants written in this file, never user input.
const PALETTE = {
  W: '#e8f1ff', // suit white
  V: '#27d8ff', // visor / glass cyan
  S: '#7d93b3', // suit grey-blue
  B: '#2b3a55', // boots and outlines
  C: '#1aa9d6', // core outer glow
  L: '#d9faff', // core highlight
  M: '#c9d4e6', // pod shell
  R: '#ff6b5c', // pod warning stripe
};
const SPRITES = {
  astronaut: [
    '..WWWW..',
    '.WWWWWW.',
    '.WVVVVW.',
    '.WVVVVW.',
    '..WWWW..',
    '.SSSSSS.',
    'SSSSSSSS',
    '.BB..BB.',
  ],
  'energy-core': [
    '...CC...',
    '..CCCC..',
    '.CCLLCC.',
    'CCLLLLCC',
    'CCLLLLCC',
    '.CCLLCC.',
    '..CCCC..',
    '...CC...',
  ],
  'escape-pod': [
    '..MMMM..',
    '.MMMMMM.',
    'MMVVVVMM',
    'MMVVVVMM',
    'MMMMMMMM',
    'MRMMMMRM',
    'MRMMMMRM',
    '.BB..BB.',
  ],
};
const KIND_NAMES = { astronaut: 'Astronaut', 'energy-core': 'Energy core', barrier: 'Space station barrier', 'escape-pod': 'Emergency escape pod' };

function spriteSvg(rows) {
  const cells = rows.flatMap((row, y) => [...row].map((ch, x) => (PALETTE[ch] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${PALETTE[ch]}"/>` : '')));
  return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${cells.join('')}</svg>`;
}

/** Which space element a cell shows: the explorer, a barrier, the core, the pod, or nothing. */
function cellKind(x, y, state) {
  if (board.walls.some((w) => w.x === x && w.y === y)) return 'barrier';
  if (state && state.position.x === x && state.position.y === y) return 'astronaut';
  const collected = state?.collected ?? [];
  if (board.treasures.some((t) => t.x === x && t.y === y && !collected.includes(t.id))) return 'energy-core';
  if (board.exit.x === x && board.exit.y === y) return 'escape-pod';
  return '';
}

function render() {
  const grid = $('#board');
  grid.replaceChildren();
  if (confirmed && boards[confirmed.boardId]) board = boards[confirmed.boardId];
  const s = confirmed?.state;
  if (board) {
    const size = board.width > 3 ? 54 : 80;
    grid.style.gridTemplateColumns = `repeat(${board.width}, ${size}px)`;
    grid.style.gridTemplateRows = `repeat(${board.height}, ${size}px)`;
  }
  if (board) {
    for (let y = 0; y < board.height; y += 1) {
      for (let x = 0; x < board.width; x += 1) {
        const cell = document.createElement('div');
        const kind = cellKind(x, y, s);
        cell.className = 'cell' + (kind ? ` ${kind}` : '');
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.dataset.kind = kind;
        if (kind && kind !== 'barrier') cell.innerHTML = spriteSvg(SPRITES[kind]);
        if (kind) cell.setAttribute('aria-label', KIND_NAMES[kind]);
        grid.append(cell);
      }
    }
  }
  const show = (field, value) => { $(`[data-field="${field}"]`).textContent = value; };
  show('position', s ? `(${s.position.x},${s.position.y})` : '-');
  show('movesRemaining', s ? String(s.movesRemaining) : '-');
  show('score', s ? String(s.score) : '-');
  show('collected', s ? (s.collected.length ? s.collected.join(', ') : 'none') : '-');
  show('status', s ? s.status : '-');
  if (confirmed) $('#session-id').value = confirmed.sessionId;
  $('#board-name').textContent = confirmed && board ? board.name : '';
  // HUD: mission, mode, difficulty and a moves meter, all taken from the confirmed session.
  const boardId = confirmed?.boardId ?? '';
  const modeName = boardId === 'reference' ? 'Classic Mission'
    : boardId === 'practice-6x6' ? 'Training Mission'
    : boardId.startsWith('expedition-') ? 'Expedition' : '-';
  const level = /^expedition-(easy|medium|hard)-/.exec(boardId);
  $('[data-field="mission"]').textContent = board && confirmed ? `${board.width}x${board.height} station` : '-';
  $('[data-field="mode"]').textContent = modeName;
  $('[data-field="difficulty"]').textContent = level ? level[1] : '-';
  $('#moves-bar').style.width = s && board ? `${Math.max(0, (s.movesRemaining / board.initialMoves) * 100)}%` : '0%';

  // G1: a finished game shows a completion message and keeps the move controls disabled.
  const completion = $('#completion');
  completion.hidden = !gameOver();
  completion.textContent = s?.status === 'won'
    ? 'Escape complete: the astronaut collected the energy core and reached the escape pod.'
    : s?.status === 'lost'
      ? 'Out of moves: the astronaut is stranded on the station. Choose New mission to try again.'
      : '';
  updateMoveControls();
  const outcome = $('#outcome');
  outcome.hidden = !gameOver();
  outcome.dataset.status = s?.status ?? '';
  outcome.textContent = s?.status === 'won'
    ? `Mission complete. Final score ${s.score}.`
    : s?.status === 'lost' ? 'Mission failed. Out of moves. Choose New mission to try again.' : '';
  try { scene3d?.update(board, s); } catch { /* the 2D map still shows the same state */ }
  drawMinimap($('#minimap'), board, s);
}

let busy = false;

/** True once the confirmed game is won or lost. Only the server decides this. */
function gameOver() {
  const status = confirmed?.state?.status;
  return status === 'won' || status === 'lost';
}

/** Move buttons are off while a request is in flight or after the game has ended. */
function updateMoveControls() {
  for (const button of document.querySelectorAll('[data-direction]')) {
    button.disabled = busy || gameOver();
  }
}

function setBusy(value) {
  busy = value;
  $('#busy').hidden = !value;
  for (const button of document.querySelectorAll('button')) button.disabled = value;
  updateMoveControls();
}

function showError(error) {
  const box = $('#error');
  if (!error) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.textContent = `${error.code ?? 'ERROR'}: ${error.message}` + (error.requestId ? ` (request ${error.requestId})` : '');
}

/**
 * Sound and Mission Control, driven only by server-confirmed changes. A new mission announces its start.
 * A loaded session is silent: nothing about it is new to the player.
 */
function notify(before, after, { created = false, blocked = false, silent = false, direction, message } = {}) {
  if (silent) return;
  const caption = $('#caption');
  if (blocked) {
    // The refused move: one collision reaction (sound, 3D impact, HUD note), and the Mission Control caption.
    reportCollision({ direction, message, scene: scene3d, note: $('#impact-note') });
    announce('blocked', { captionElement: caption });
    return;
  }
  if (!after) return;
  if (!created && before && before.sessionId !== after.sessionId) return;
  const events = created ? ['start'] : eventsFor(before, after);
  const moved = !!before && (before.state.position.x !== after.state.position.x || before.state.position.y !== after.state.position.y);
  const bigEvent = events.some((key) => key === 'core' || key === 'won' || key === 'lost');
  if (moved && !bigEvent && !created) playSound('move');
  // Several events from one action: each plays its sound; the last caption shown is the most important one.
  const ordered = events.includes('lowMoves') ? ['lowMoves', ...events.filter((key) => key !== 'lowMoves')] : events;
  for (const key of ordered) announce(key, { captionElement: caption });
}

/** Runs one request; confirmed state is assigned only after the awaited request succeeds. */
async function perform(work, options = {}) {
  setBusy(true);
  showError(null);
  const before = confirmed;
  try {
    const envelope = await work();
    await boardFor(envelope.boardId);
    confirmed = envelope;
    rememberSessionId(confirmed.sessionId);
    notify(before, confirmed, options);
  } catch (error) {
    showError(error); // recoverable: the previous confirmed state stays on screen
    if (error.code === 'ILLEGAL_ACTION') notify(before, null, { blocked: true, direction: options.direction, message: error.message });
  } finally {
    setBusy(false);
    render();
  }
}

$('#new-game').addEventListener('click', () => perform(() => createSession($('#board-select').value, $('#difficulty-select').value), { created: true }));
$('#load-session').addEventListener('click', () => perform(() => loadSession($('#session-id').value.trim()), { silent: true }));
for (const button of document.querySelectorAll('[data-direction]')) {
  button.addEventListener('click', () => {
    if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
    const fail = $('#fail-next').checked;
    $('#fail-next').checked = false; // the failure hook applies to one request only
    perform(() => sendAction(confirmed.sessionId, button.dataset.direction, fail), { direction: button.dataset.direction });
  });
}

$('#hint').addEventListener('click', async () => {
  if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
  const box = $('#hint-result');
  setBusy(true);
  showError(null);
  try {
    const advice = await requestHint(confirmed.sessionId); // advice only: confirmed state is not replaced
    box.hidden = false;
    box.dataset.source = advice.source;
    box.textContent = advice.hint
      ? `Mission Control (${advice.source}): ${advice.hint.action.direction} - ${advice.hint.explanation}`
      : `Mission Control (${advice.source}): no permitted move`;
  } catch (error) {
    if (error.code === 'HINT_UNAVAILABLE') {
      // G2: a clear message in the hint area; the game is not changed by a hint request.
      box.hidden = false;
      box.dataset.source = 'unavailable';
      box.textContent = 'Mission Control is unavailable right now. Your game is unchanged.';
    } else {
      box.hidden = true;
      showError(error);
    }
  } finally {
    setBusy(false);
  }
});

/** G2: on page load, reload the last session this browser remembers (if any). */
async function restoreSavedSession() {
  const id = savedSessionId();
  if (!id) return;
  setBusy(true);
  try {
    const envelope = await loadSession(id);
    await boardFor(envelope.boardId);
    confirmed = envelope;
  } catch (error) {
    if (error.code === 'NOT_FOUND') {
      forgetSessionId();
      showError({ code: 'NOT_FOUND', message: 'Your last saved game could not be found. Choose New game to start again.' });
    } else {
      showError(error);
    }
  } finally {
    setBusy(false);
    render();
  }
}

boardFor('reference').then(() => { board = boards.reference; render(); return restoreSavedSession(); }).catch(showError);

// ---- Keyboard controls: WASD and arrow keys send the same moves as the on-screen buttons ----
// The server still decides every move: a key only presses the matching button, and that button
// is disabled while a request is running or after the game is over.
const MOVE_KEYS = {
  w: 'north', arrowup: 'north',
  a: 'west', arrowleft: 'west',
  s: 'south', arrowdown: 'south',
  d: 'east', arrowright: 'east',
};
function pressFlash(button) {
  button.classList.add('pressed');
  setTimeout(() => button.classList.remove('pressed'), 180);
}
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const direction = MOVE_KEYS[event.key.toLowerCase()];
  if (!direction) return;
  const target = event.target;
  // Typing in the session box or any field is never a move.
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
  event.preventDefault(); // no page scrolling from the arrow keys during play
  if (event.repeat) return; // holding a key sends one move, not many
  const button = document.querySelector(`[data-direction="${direction}"]`);
  if (!button || button.disabled) return;
  pressFlash(button);
  button.click();
});

// ---- Sound settings: browser preferences only. They never change game state. ----
// Browsers block audio until the player interacts, so the first click or key press unlocks it.
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, unlockAudio, true);
{
  const settings = getAudioSettings();
  $('#vol-master').value = String(settings.master);
  $('#vol-sfx').value = String(settings.sfx);
  $('#mute-all').checked = settings.muted;
}
$('#vol-master').addEventListener('input', (e) => setAudioSettings({ master: Number(e.target.value) }));
$('#vol-sfx').addEventListener('input', (e) => setAudioSettings({ sfx: Number(e.target.value) }));
$('#mute-all').addEventListener('change', (e) => setAudioSettings({ muted: e.target.checked }));

// Ambient motion pauses while the tab is in the background.
document.addEventListener('visibilitychange', () => document.body.classList.toggle('idle', document.hidden));
