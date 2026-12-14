// Station minimap: a small top-down picture of the confirmed board and state. It only reads the board and
// the confirmed state the server returned, so it cannot show a position or core the server has not confirmed.
const COLOURS = {
  floor: '#0d1b33',
  grid: '#1d3a63',
  barrier: '#5a6f96',
  core: '#27d8ff',
  exit: '#7dffb0',
  explorer: '#ffffff',
  explorerRing: '#27d8ff',
};

/** Draws the board onto the canvas. With no board or state, the canvas is cleared. */
export function drawMinimap(canvas, board, state) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  if (!board || !state) {
    canvas.dataset.position = '';
    canvas.dataset.cores = '';
    return;
  }

  const cols = board.width;
  const rows = board.height;
  const cell = size / Math.max(cols, rows);
  const offsetX = (size - cell * cols) / 2;
  const offsetY = (size - cell * rows) / 2;
  const cx = (x) => offsetX + x * cell + cell / 2;
  const cy = (y) => offsetY + y * cell + cell / 2;

  ctx.fillStyle = COLOURS.floor;
  ctx.fillRect(offsetX, offsetY, cell * cols, cell * rows);
  ctx.strokeStyle = COLOURS.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= cols; x += 1) {
    ctx.beginPath(); ctx.moveTo(offsetX + x * cell, offsetY); ctx.lineTo(offsetX + x * cell, offsetY + rows * cell); ctx.stroke();
  }
  for (let y = 0; y <= rows; y += 1) {
    ctx.beginPath(); ctx.moveTo(offsetX, offsetY + y * cell); ctx.lineTo(offsetX + cols * cell, offsetY + y * cell); ctx.stroke();
  }

  ctx.fillStyle = COLOURS.barrier;
  for (const w of board.walls) ctx.fillRect(offsetX + w.x * cell + 1, offsetY + w.y * cell + 1, cell - 2, cell - 2);

  const collected = state.collected ?? [];
  let uncollected = 0;
  for (const t of board.treasures) {
    if (collected.includes(t.id)) continue;
    uncollected += 1;
    ctx.fillStyle = COLOURS.core;
    ctx.beginPath(); ctx.arc(cx(t.x), cy(t.y), cell * 0.28, 0, Math.PI * 2); ctx.fill();
  }

  ctx.strokeStyle = COLOURS.exit;
  ctx.lineWidth = Math.max(2, cell * 0.12);
  ctx.beginPath(); ctx.arc(cx(board.exit.x), cy(board.exit.y), cell * 0.34, 0, Math.PI * 2); ctx.stroke();

  const p = state.position;
  ctx.fillStyle = COLOURS.explorerRing;
  ctx.beginPath(); ctx.arc(cx(p.x), cy(p.y), cell * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = COLOURS.explorer;
  ctx.beginPath(); ctx.arc(cx(p.x), cy(p.y), cell * 0.27, 0, Math.PI * 2); ctx.fill();

  canvas.dataset.position = `${p.x},${p.y}`;
  canvas.dataset.cores = String(uncollected);
  canvas.setAttribute('aria-label', `Station minimap: astronaut at ${p.x}, ${p.y}; ${uncollected} energy core${uncollected === 1 ? '' : 's'} left`);
}
