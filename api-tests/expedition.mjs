// Expedition API checks (HTTP only, no browser). Each generated map is re-checked here with an independent
// breadth-first search written in JavaScript, not by trusting the server.
//  1. Each new Expedition session is a 9x9 map; start, exit and cores are placed legally and distinct.
//  2. The exit is reachable after collecting every core, and the budget allows that route.
//  3. The maps differ from each other (uniqueness across seeds).
//  4. The same board ID always returns the same map (determinism).
//  5. A legal move is accepted and a blocked move is refused without spending a move.
// Run: node api-tests/expedition.mjs http://127.0.0.1:5077 [layout-output-file]
import { writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const outFile = process.argv[3];
let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} EXP: ${message}`); if (!ok) failures += 1; };
const json = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

// Independent solver: same rules as the C# rules engine.
function solve(board) {
  const wall = new Set(board.walls.map((w) => `${w.x},${w.y}`));
  const core = new Map(board.treasures.map((t, i) => [`${t.x},${t.y}`, i]));
  const full = (1 << board.treasures.length) - 1;
  const q = [[board.start.x, board.start.y, 0, 0]];
  const seen = new Set([`${board.start.x},${board.start.y},0`]);
  for (let head = 0; head < q.length; head += 1) {
    const [x, y, mask, depth] = q[head];
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= board.width || ny >= board.height || wall.has(`${nx},${ny}`)) continue;
      const nm = core.has(`${nx},${ny}`) ? mask | (1 << core.get(`${nx},${ny}`)) : mask;
      if (nx === board.exit.x && ny === board.exit.y && nm === full) return depth + 1;
      const key = `${nx},${ny},${nm}`;
      if (!seen.has(key)) { seen.add(key); q.push([nx, ny, nm, depth + 1]); }
    }
  }
  return -1;
}

const layouts = [];
const difficulties = ['easy', 'medium', 'hard'];
const shortestBy = {};
for (let i = 0; i < 12; i += 1) {
  const difficulty = difficulties[i % 3];
  const created = await json('POST', '/api/sessions', { boardId: 'expedition', difficulty });
  check(created.status === 201, `new ${difficulty} expedition session created (status ${created.status})`);
  const boardId = created.body.boardId;
  const board = (await json('GET', `/api/boards/${boardId}`)).body;
  const occupied = new Set(board.walls.map((w) => `${w.x},${w.y}`));
  const start = `${board.start.x},${board.start.y}`, exit = `${board.exit.x},${board.exit.y}`;
  const cores = board.treasures.map((t) => `${t.x},${t.y}`);
  const legal = board.width === 9 && board.height === 9
    && !occupied.has(start) && !occupied.has(exit) && start !== exit
    && cores.every((c) => !occupied.has(c) && c !== start && c !== exit)
    && new Set(cores).size === cores.length;
  check(legal, `${boardId}: 9x9, start/exit/cores legal and distinct`);
  const shortest = solve(board);
  check(shortest > 0 && board.initialMoves >= shortest,
    `${boardId}: exit reachable after all cores (shortest ${shortest}), budget ${board.initialMoves} allows it`);
  const threshold = { easy: 14, medium: 18, hard: 22 }[difficulty];
  check(shortest >= threshold, `${boardId}: ${difficulty} route is at least ${threshold} moves (got ${shortest})`);
  (shortestBy[difficulty] ??= []).push(shortest);
  layouts.push(JSON.stringify([board.walls, board.treasures, board.start, board.exit]));

  if (i === 0) {
    const again = (await json('GET', `/api/boards/${boardId}`)).body;
    check(JSON.stringify(again) === JSON.stringify(board), `${boardId}: the same ID returns the same map (determinism)`);
    const session = created.body;
    const legalMove = ['north', 'south', 'east', 'west'].find((d) => {
      const dx = { east: 1, west: -1 }[d] ?? 0, dy = { south: 1, north: -1 }[d] ?? 0;
      const nx = session.state.position.x + dx, ny = session.state.position.y + dy;
      return nx >= 0 && ny >= 0 && nx < 9 && ny < 9 && !occupied.has(`${nx},${ny}`);
    });
    const moved = await json('POST', `/api/sessions/${session.sessionId}/actions`, { type: 'move', direction: legalMove });
    check(moved.status === 200 && moved.body.state.movesRemaining === session.state.movesRemaining - 1,
      `legal move ${legalMove} is accepted and spends one move`);
    // Find a direction that is really blocked from the current position (edge or wall) and try it.
    const here = moved.body.state.position;
    const blockedDirection = ['north', 'south', 'east', 'west'].find((d) => {
      const dx = { east: 1, west: -1 }[d] ?? 0, dy = { south: 1, north: -1 }[d] ?? 0;
      const nx = here.x + dx, ny = here.y + dy;
      return nx < 0 || ny < 0 || nx >= 9 || ny >= 9 || occupied.has(`${nx},${ny}`);
    });
    if (blockedDirection) {
      const blocked = await json('POST', `/api/sessions/${session.sessionId}/actions`, { type: 'move', direction: blockedDirection });
      const after = (await json('GET', `/api/sessions/${session.sessionId}`)).body;
      check(blocked.status === 409 && blocked.body.code === 'ILLEGAL_ACTION', `a blocked move (${blockedDirection}) is refused with ILLEGAL_ACTION`);
      check(JSON.stringify(after.state.position) === JSON.stringify(here) && after.state.movesRemaining === moved.body.state.movesRemaining,
        'a refused move does not change the stored state or spend a move');
    }
  }
}

check(new Set(layouts).size === layouts.length, `all ${layouts.length} generated maps are different (uniqueness)`);
for (const d of difficulties) {
  const values = shortestBy[d] ?? [];
  console.log(`  info EXP: ${d} shortest routes: ${values.join(', ')}`);
}
if (outFile) writeFileSync(outFile, layouts.join('\n') + '\n');

const bad = await json('POST', '/api/sessions', { boardId: 'expedition', difficulty: 'impossible' });
check(bad.status === 400 && bad.body.code === 'INVALID_REQUEST', 'an unknown difficulty is refused with 400 INVALID_REQUEST');
const reference = (await json('GET', '/api/boards/reference')).body;
check(reference.width === 3 && reference.height === 3, 'the 3x3 reference board is unchanged');

if (failures > 0) { console.log(`FAIL EXP check: ${failures} check(s) failed`); process.exit(1); }
console.log('PASS EXP check');
