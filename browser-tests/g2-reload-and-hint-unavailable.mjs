import { launchOptions } from './launch.mjs';
// G2 acceptance check (browser):
//  1. Reloading the page restores the last confirmed game without re-entering the session ID.
//  2. When the hint service is unavailable (HTTP 503), the page shows a clear message and the
//     game state does not change. The 503 is simulated in the browser, so no server is stopped.
//
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/g2-reload-and-hint-unavailable.mjs http://127.0.0.1:5055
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
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} G2: ${message}`);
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

  // Part 1: reload recovery.
  await page.click('#new-game');
  await idle();
  await page.click('[data-direction="east"]');
  await idle();
  check((await field('position')) === '(1,0)', 'before reload: East moved the explorer to (1,0)');

  await page.reload();
  await page.waitForSelector('.cell', { state: 'attached' });
  await page.waitForFunction(() => document.querySelector('[data-field="position"]').innerText !== '-', null, { timeout: 5000 }).catch(() => {});
  const afterReload = { position: await field('position'), moves: await field('movesRemaining') };
  check(afterReload.position === '(1,0)' && afterReload.moves === '5',
    `after reload without re-entering the ID: position ${afterReload.position}, moves ${afterReload.moves}`);

  // Part 2: hint service unavailable (simulated 503 in the browser).
  await page.route('**/api/sessions/*/hint', (route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'HINT_UNAVAILABLE', message: 'The hint service is unavailable; game state is unchanged.', requestId: 'req-simulated' }),
  }));
  await page.click('#hint');
  await idle();

  const hintBox = page.locator('#hint-result');
  const hintVisible = await hintBox.isVisible();
  const hintText = hintVisible ? await hintBox.innerText() : '';
  check(hintVisible && /unavailable/i.test(hintText) && /unchanged/i.test(hintText),
    `hint unavailable shows a clear message in the hint area (visible=${hintVisible}, text="${hintText}")`);
  check((await field('position')) === '(1,0)' && (await field('movesRemaining')) === '5',
    'game state unchanged after the hint failure');
  await page.unroute('**/api/sessions/*/hint');
  await context.close();
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL G2 check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS G2 check');
