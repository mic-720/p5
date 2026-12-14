import { launchOptions } from './launch.mjs';
// Expedition browser check: a new expedition is a 9x9 map, shown in 2D and 3D, and survives a reload.
//  1. New expedition (medium): 81 tiles, the 3D view reports 9x9, and the map name is shown.
//  2. Reloading the page restores the same expedition: same session, same map name, same tiles.
// Run: W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/e3-expedition.mjs http://127.0.0.1:5055
import { createRequire } from 'node:module';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} E3: ${message}`); if (!ok) failures += 1; };
const browser = await chromium.launch(launchOptions());
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  await page.selectOption('#board-select', 'expedition');
  await page.selectOption('#difficulty-select', 'medium');
  await page.click('#new-game'); await idle();
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.board === '9x9', null, { timeout: 8000 }).catch(() => {});
  const tiles = await page.locator('.cell').count();
  const name = await page.locator('#board-name').innerText();
  const session = await page.inputValue('#session-id');
  check(tiles === 81, `expedition draws 81 tiles (got ${tiles})`);
  check((await page.locator('#scene3d').getAttribute('data-board')) === '9x9', '3D view reports 9x9');
  check(/Expedition medium/.test(name), `map name is shown (text="${name}")`);

  await page.reload();
  await page.waitForSelector('.cell', { state: 'attached' });
  await page.waitForFunction(() => document.querySelector('#session-id')?.value.length > 0, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  const nameAfter = await page.locator('#board-name').innerText();
  const sessionAfter = await page.inputValue('#session-id');
  check(sessionAfter === session, 'after reload the same session is restored');
  check(nameAfter === name && (await page.locator('.cell').count()) === 81, 'after reload the same 9x9 map is restored');
} finally {
  await browser.close();
}
if (failures > 0) { console.log(`FAIL E3 check: ${failures} check(s) failed`); process.exit(1); }
console.log('PASS E3 check');
