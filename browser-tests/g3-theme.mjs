import { launchOptions } from './launch.mjs';
// G3 acceptance check (browser): the page is branded as "Space Station: Escape Protocol" and the
// board shows the space theme elements in the reference positions.
//
// The theme is presentation only: the board positions, rules and API field names are unchanged.
//
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/g3-theme.mjs http://127.0.0.1:5055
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

const TITLE = 'Space Station: Escape Protocol';
let failures = 0;
function check(condition, message) {
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} G3: ${message}`);
  if (!condition) failures += 1;
}

const browser = await chromium.launch(launchOptions());
try {
  const page = await browser.newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });

  // Branding
  const title = await page.title();
  const heading = await page.locator('h1').innerText();
  check(title === TITLE, `page title is "${TITLE}" (got "${title}")`);
  check(heading === TITLE, `heading is "${TITLE}" (got "${heading}")`);

  // Mission Control replaces the plain Hint label; the control id stays #hint.
  const hintLabel = await page.locator('#hint').innerText();
  check(/Mission Control/.test(hintLabel), `hint button is labelled for Mission Control (got "${hintLabel}")`);

  // Space elements in the reference positions. Each cell carries data-kind.
  await page.click('#new-game');
  await idle();
  const kindAt = (x, y) => page.locator(`.cell[data-x="${x}"][data-y="${y}"]`).getAttribute('data-kind');
  const start = await kindAt(0, 0);
  const core = await kindAt(2, 0);
  const barrier = await kindAt(1, 1);
  const pod = await kindAt(2, 2);
  check(start === 'astronaut', `astronaut at start (0,0) (got "${start}")`);
  check(core === 'energy-core', `energy core at (2,0) (got "${core}")`);
  check(barrier === 'barrier', `space station barrier at (1,1) (got "${barrier}")`);
  check(pod === 'escape-pod', `emergency escape pod at (2,2) (got "${pod}")`);

  // Moving onto the energy core collects it: the astronaut stands there and the score is 10.
  await page.click('[data-direction="east"]');
  await idle();
  await page.click('[data-direction="east"]');
  await idle();
  check((await kindAt(2, 0)) === 'astronaut', 'astronaut reached the energy core cell (2,0)');
  const score = await page.locator('[data-field="score"]').innerText();
  check(score === '10', `score is 10 after collecting the energy core (got "${score}")`);
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL G3 theme check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS G3 theme check');
