import { launchOptions } from './launch.mjs';
// G3 acceptance check (browser): failures explain themselves.
//  1. A blocked move at the edge (EDGE) and at a barrier (WALL) shows a plain-language explanation
//     that says no move was spent, and keeps the error code and the request ID.
//  2. A real save failure (after-write training failure, TRAINING_FAILURES=1 set by run.py serve)
//     shows a plain-language explanation with SAVE_FAILED and the request ID, and the confirmed
//     position on screen does not change.
//
// Run (server must be running with TRAINING_FAILURES=1, as run.py serve does):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/g3-failures.mjs http://127.0.0.1:5055
//
// Exit code 0 = all checks passed; 1 = at least one check failed; 2 = setup problem.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) {
  console.error('Set W5_BROWSER_DIR to the supplied browser folder (contains node_modules/playwright).');
  process.exit(2);
}
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
function check(condition, message) {
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} G3: ${message}`);
  if (!condition) failures += 1;
}

const browser = await chromium.launch(launchOptions());
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const field = (name) => page.locator(`[data-field="${name}"]`).innerText();
  const errorBox = page.locator('#error');
  const errorText = async () => ((await errorBox.isVisible()) ? await errorBox.innerText() : '');

  await page.click('#new-game');
  await idle();

  // Part 1: blocked moves, real server responses.
  await page.click('[data-direction="north"]'); // from (0,0) north leaves the board
  await idle();
  let text = await errorText();
  check(/ILLEGAL_ACTION/.test(text), `edge move keeps the contract code ILLEGAL_ACTION (text="${text}")`);
  check(/request req-/.test(text), 'edge move keeps the request ID');
  check(/cannot leave the station/i.test(text) && /no move was spent/i.test(text),
    'edge move explains in plain language that the explorer cannot leave and no move was spent');

  await page.click('[data-direction="east"]'); // to (1,0)
  await idle();
  await page.click('[data-direction="south"]'); // (1,1) is a barrier
  await idle();
  text = await errorText();
  check(/ILLEGAL_ACTION/.test(text), `barrier move keeps the contract code ILLEGAL_ACTION (text="${text}")`);
  check(/request req-/.test(text), 'barrier move keeps the request ID');
  check(/barrier blocks/i.test(text) && /no move was spent/i.test(text),
    'barrier move names the barrier and says no move was spent');
  check((await field('position')) === '(1,0)', 'blocked move left the explorer at (1,0)');

  // Part 2: real save failure (the server fails after the write, before commit).
  await page.route('**/api/sessions/*/actions', (route) => route.continue({
    headers: { ...route.request().headers(), 'x-training-failure': 'after-write' },
  }));
  await page.click('[data-direction="east"]'); // a valid move that the server will fail to save
  await idle();
  text = await errorText();
  check(/SAVE_FAILED/.test(text), `save failure shows the error code SAVE_FAILED (text="${text}")`);
  check(/request req-/.test(text), 'save failure keeps the request ID');
  check(/could not be saved/i.test(text) && /unchanged/i.test(text) && /try the move again/i.test(text),
    'save failure explains that the position is unchanged and tells the player to try the move again');
  check((await field('position')) === '(1,0)', 'after the save failure the confirmed position is still (1,0)');
  await page.unroute('**/api/sessions/*/actions');

  await context.close();
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL G3 check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS G3 check');
