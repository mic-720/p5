// Supplied page logic: renders confirmed state only. Busy/error is UI state, separate from
// the game's playing/won/lost status. No automatic state-changing retries.
import { getBoard, createSession, loadSession, sendAction, requestHint } from './client.js';

const $ = (selector) => document.querySelector(selector);
let board = null;
let confirmed = null; // the last envelope the server confirmed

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
  const s = confirmed?.state;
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

  // G1: a finished game shows a completion message and keeps the move controls disabled.
  const completion = $('#completion');
  completion.hidden = !gameOver();
  completion.textContent = s?.status === 'won'
    ? 'Escape complete: the astronaut collected the energy core and reached the escape pod.'
    : s?.status === 'lost'
      ? 'Out of moves: the astronaut is stranded on the station. Choose New mission to try again.'
      : '';
  updateMoveControls();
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

/** Runs one request; confirmed state is assigned only after the awaited request succeeds. */
async function perform(work) {
  setBusy(true);
  showError(null);
  try {
    confirmed = await work();
    rememberSessionId(confirmed.sessionId);
  } catch (error) {
    showError(error); // recoverable: the previous confirmed state stays on screen
  } finally {
    setBusy(false);
    render();
  }
}

$('#new-game').addEventListener('click', () => perform(() => createSession()));
$('#load-session').addEventListener('click', () => perform(() => loadSession($('#session-id').value.trim())));
for (const button of document.querySelectorAll('[data-direction]')) {
  button.addEventListener('click', () => {
    if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
    const fail = $('#fail-next').checked;
    $('#fail-next').checked = false; // the failure hook applies to one request only
    perform(() => sendAction(confirmed.sessionId, button.dataset.direction, fail));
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
    confirmed = await loadSession(id);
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

getBoard().then((b) => { board = b; render(); return restoreSavedSession(); }).catch(showError);
