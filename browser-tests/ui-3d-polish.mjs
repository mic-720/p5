import { launchOptions } from './launch.mjs';
// 3D UI polish check (browser): outcome banners and refused moves.
//  1. A refused move (north from the start, off the board) leaves the 3D position unchanged.
//  2. Winning the reference board (east, east, south, south) shows "Mission complete" with final score 10.
//  3. Running out of moves on the reference board shows "Mission failed".
// Run: W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/ui-3d-polish.mjs http://127.0.0.1:5055
import { createRequire } from 'node:module';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} UI: ${message}`); if (!ok) failures += 1; };
const browser = await chromium.launch(launchOptions());
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const outcome = () => page.locator('#outcome').innerText().catch(() => '');
  const pos3d = () => page.locator('#scene3d').getAttribute('data-explorer');

  await page.selectOption('#board-select', 'reference');
  await page.click('#new-game'); await idle();
  await page.click('[data-direction="north"]'); await idle();
  check((await pos3d()) === '0,0', `refused move keeps the 3D astronaut at 0,0 (got ${await pos3d()})`);

  for (const d of ['east', 'east', 'south', 'south']) { await page.click(`[data-direction="${d}"]`); await idle(); }
  const won = await outcome();
  check(/Mission complete/.test(won) && /score 10/.test(won), `win shows the completion banner (text="${won}")`);

  await page.click('#new-game'); await idle();
  for (const d of ['east', 'west', 'east', 'west', 'east', 'west']) { await page.click(`[data-direction="${d}"]`); await idle(); }
  const lost = await outcome();
  check(/Mission failed/.test(lost), `running out of moves shows the failure banner (text="${lost}")`);
} finally {
  await browser.close();
}
if (failures > 0) { console.log(`FAIL UI check: ${failures} check(s) failed`); process.exit(1); }
console.log('PASS UI check');
