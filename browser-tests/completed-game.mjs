import { launchOptions } from './launch.mjs';
// G1 acceptance check (browser): a completed game shows a completion message, disables the
// move controls, and the API rejects a further move without changing stored state.
//
// Run (server must be running, e.g. run.py serve --source <this project> ...):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055
//
// Exit code 0 = all checks passed; 1 = at least one check failed.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) {
  console.error('Set W5_BROWSER_DIR to the supplied browser folder (contains node_modules/playwright).');
  process.exit(2);
}
// Load Playwright from the supplied browser folder, where `npm ci` installed it.
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
function check(condition, message) {
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} G1: ${message}`);
  if (!condition) failures += 1;
}

const directions = ['north', 'east', 'south', 'west'];
const browser = await chromium.launch(launchOptions());
try {
  const page = await browser.newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const click = async (selector) => { await page.click(selector); await idle(); };

  // Win the reference game: East, East, South, South (score 10).
  await click('#new-game');
  for (const d of ['east', 'east', 'south', 'south']) await click(`[data-direction="${d}"]`);

  const status = await page.locator('[data-field="status"]').innerText();
  const score = await page.locator('[data-field="score"]').innerText();
  check(status === 'won' && score === '10', `game is won with score 10 (status=${status}, score=${score})`);

  // G1 user-visible part 1: a completion message is shown.
  const completion = page.locator('#completion');
  const messageVisible = (await completion.count()) === 1 && (await completion.isVisible());
  check(messageVisible, 'a completion message (#completion) is visible');

  // G1 user-visible part 2: all four move controls are disabled.
  const enabled = [];
  for (const d of directions) {
    if (!(await page.locator(`[data-direction="${d}"]`).isDisabled())) enabled.push(d);
  }
  check(enabled.length === 0, `all move controls disabled (still enabled: ${enabled.join(', ') || 'none'})`);

  // Regression: the API rejects a move after completion and stored state does not change.
  const result = await page.evaluate(async () => {
    const id = document.querySelector('#session-id').value;
    const before = await (await fetch(`/api/sessions/${id}`)).json();
    const attempt = await fetch(`/api/sessions/${id}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'move', direction: 'west' }),
    });
    const body = await attempt.json();
    const after = await (await fetch(`/api/sessions/${id}`)).json();
    return { status: attempt.status, code: body.code, same: JSON.stringify(before) === JSON.stringify(after) };
  });
  check(result.status === 409 && result.code === 'GAME_COMPLETE', `move after completion: 409 GAME_COMPLETE (got ${result.status} ${result.code})`);
  check(result.same, 'stored state unchanged after the rejected move after completion');
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL G1 completed-game check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS G1 completed-game check');
