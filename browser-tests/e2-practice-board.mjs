import { launchOptions } from './launch.mjs';
// Enhancement E2 acceptance check (browser): a 6x6 practice board, next to the unchanged 3x3 reference contract.
//  1. GET /api/boards/practice-6x6 is 6x6, and GET /api/boards/reference is still 3x3.
//  2. The page offers the practice board; a new mission on it draws 36 tiles and the 3D view reports 6x6.
//  3. The shortest winning route (20 moves, budget 24) wins through the page: status won, 4 moves left, score 45.
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/e2-practice-board.mjs http://127.0.0.1:5055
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

// The shortest winning route on the practice board (found by breadth-first search with the rules).
const route = 'south south south east east south south east east north north north east north north south south south south south'.split(' ');

let failures = 0;
function check(condition, message) {
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} E2: ${message}`);
  if (!condition) failures += 1;
}

const browser = await chromium.launch(launchOptions());
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

  // Part 1: the API.
  const practice = await context.request.get(`${base}/api/boards/practice-6x6`);
  const practiceBody = practice.ok() ? await practice.json() : null;
  check(practice.status() === 200 && practiceBody?.width === 6 && practiceBody?.height === 6,
    `GET /api/boards/practice-6x6 is 6x6 (status ${practice.status()})`);
  const reference = await context.request.get(`${base}/api/boards/reference`);
  const referenceBody = await reference.json();
  check(reference.status() === 200 && referenceBody.width === 3 && referenceBody.height === 3,
    'GET /api/boards/reference is still the 3x3 contract board');

  // Part 2: the page.
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  await page.selectOption('#board-select', 'practice-6x6', { timeout: 2000 }).catch(() => {});
  await page.click('#new-game');
  await idle();
  check((await page.locator('.cell').count()) === 36, `new practice mission draws 36 tiles (got ${await page.locator('.cell').count()})`);
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.board === '6x6', null, { timeout: 5000 }).catch(() => {});
  check((await page.locator('#scene3d').getAttribute('data-board')) === '6x6', '3D view reports the 6x6 board');

  // Part 3: a full winning playthrough through the page.
  const field = (name) => page.locator(`[data-field="${name}"]`).innerText();
  if ((await page.locator('.cell').count()) === 36) {
    for (const direction of route) {
      await page.click(`[data-direction="${direction}"]`);
      await idle();
    }
  }
  check((await field('status')) === 'won', `route wins (status ${await field('status')})`);
  check((await field('movesRemaining')) === '4', `4 moves left after the 20-move route (got ${await field('movesRemaining')})`);
  check((await field('score')) === '45', `score is 45 for the three energy cores (got ${await field('score')})`);
  check((await page.locator('#scene3d').getAttribute('data-status')) === 'won', '3D view shows the win');

  await context.close();
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL E2 check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS E2 check');
