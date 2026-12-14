import { launchOptions } from './launch.mjs';
// G4 acceptance check (browser): the 3D station view follows the confirmed server state.
//  1. The Three.js canvas (#scene3d) starts with WebGL ready (data-ready="1").
//  2. A new mission places the astronaut at (0,0), with the barrier, the energy core and the escape pod shown.
//  3. An East move moves the 3D astronaut to (1,0).
//  4. Collecting the energy core at (2,0) hides it in the 3D view.
//  5. Reaching the escape pod sets the 3D status to won.
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/g4-3d-scene.mjs http://127.0.0.1:5055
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
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} G4: ${message}`);
  if (!condition) failures += 1;
}

const browser = await chromium.launch(launchOptions());
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const scene = page.locator('#scene3d');
  const attr = (name) => scene.getAttribute(`data-${name}`, { timeout: 1500 }).catch(() => null);

  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 3000 }).catch(() => {});
  check((await attr('ready')) === '1', `3D canvas is ready (data-ready=${await attr('ready')})`);

  await page.click('#new-game');
  await idle();
  check((await attr('explorer')) === '0,0', `new mission: astronaut at 0,0 (got ${await attr('explorer')})`);
  check((await attr('barriers')) === '1', `new mission: one barrier shown (got ${await attr('barriers')})`);
  check((await attr('cores')) === '1', `new mission: energy core visible (got ${await attr('cores')})`);

  await page.click('[data-direction="east"]');
  await idle();
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.explorer === '1,0', null, { timeout: 5000 }).catch(() => {});
  check((await attr('explorer')) === '1,0', `East move: 3D astronaut at 1,0 (got ${await attr('explorer')})`);

  await page.click('[data-direction="east"]');
  await idle();
  check((await attr('explorer')) === '2,0' && (await attr('cores')) === '0',
    `collecting the core at 2,0 hides it in 3D (explorer ${await attr('explorer')}, visible cores ${await attr('cores')})`);

  await page.click('[data-direction="south"]');
  await idle();
  await page.click('[data-direction="south"]');
  await idle();
  check((await attr('status')) === 'won', `reaching the escape pod sets 3D status won (got ${await attr('status')})`);

  await context.close();
} finally {
  await browser.close();
}

if (failures > 0) {
  console.log(`FAIL G4 check: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('PASS G4 check');
