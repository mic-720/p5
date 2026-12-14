import { launchOptions } from './launch.mjs';
// V1 acceptance check (browser): the visual environment, measured on painted pixels and the 3D view's state.
//  1. The space background is painted: with the app hidden, a pixel inside the planet is bright.
//     (A body background above the fixed background layer used to hide it; this check fails on that bug.)
//  2. The 3D view renders the same board sizes: 3x3 reference, 6x6 training, 9x9 expedition.
//  3. A collected energy core leaves the 3D view and the astronaut is shown after a new mission.
//  4. A win sends the astronaut into the pod and the page reports the win (status "won").
//  5. No page errors (409 for a refused move is expected).
// Run: W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/v1-environment.mjs http://127.0.0.1:5055
import { createRequire } from 'node:module';
import { join } from 'node:path';
import zlib from 'node:zlib';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} V1: ${message}`); if (!ok) failures += 1; };

/** Reads one pixel from a 1x1 PNG screenshot. A single-pixel row has no neighbours, so the stored bytes are the colour. */
function pixelOf(png) {
  let pos = 8;
  const idat = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString('ascii', pos + 4, pos + 8);
    if (type === 'IDAT') idat.push(png.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  return { r: raw[1], g: raw[2], b: raw[3] };
}

const browser = await chromium.launch(launchOptions());
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/409|status of 404/.test(m.text())) errors.push(m.text()); });
  // 404s are counted by URL below: the page has no favicon, so /favicon.ico is the only expected 404.
  page.on('response', (r) => { if (r.status() === 404 && !/\/favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`HTTP 404 ${r.url()}`); });
  await page.goto(base);
  await page.waitForSelector('#scene3d[data-ready="1"]');
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const dataset = (key) => page.evaluate((k) => document.querySelector('#scene3d').dataset[k], key);

  // 1. Background painted: hide the app, then read one pixel inside the planet.
  await page.evaluate(() => { document.querySelector('.app').style.visibility = 'hidden'; });
  await page.waitForTimeout(200);
  const planet = await page.locator('.planet').boundingBox();
  const at = { x: Math.round(planet.x + planet.width * 0.5), y: Math.round(planet.y + planet.height * 0.5) };
  const shot = await page.screenshot({ clip: { x: at.x, y: at.y, width: 1, height: 1 } });
  const { r, g, b } = pixelOf(shot);
  const luminance = 0.3 * r + 0.59 * g + 0.11 * b;
  check(luminance > 70, `planet pixel at (${at.x},${at.y}) is bright (rgb ${r},${g},${b}); the background layer is painted`);
  await page.evaluate(() => { document.querySelector('.app').style.visibility = ''; });

  // 2 and 3. Classic 3x3 mission: the astronaut is shown, and collecting the core removes it.
  await page.click('#new-game'); await idle();
  check((await dataset('board')) === '3x3', `classic board shows 3x3 (${await dataset('board')})`);
  check((await dataset('explorer')) === '0,0', `astronaut starts on (0,0) (${await dataset('explorer')})`);
  check((await dataset('cores')) === '1', 'one energy core is shown before the pickup');
  await page.click('[data-direction="east"]'); await idle();
  await page.click('[data-direction="east"]'); await idle();
  await page.waitForTimeout(900);
  check((await dataset('cores')) === '0', 'the energy core is removed from the 3D view after the pickup');

  // 4. Win on the 3x3 board: the astronaut shrinks into the pod and the page reports the win.
  await page.click('[data-direction="south"]'); await idle();
  await page.click('[data-direction="south"]'); await idle();
  await page.waitForTimeout(300);
  check((await dataset('status')) === 'won', `mission reports status "won" (${await dataset('status')})`);

  // 2. Training 6x6 and expedition 9x9 boards build in the 3D view.
  await page.selectOption('#board-select', 'practice-6x6');
  await page.click('#new-game'); await idle();
  check((await dataset('board')) === '6x6', `training board shows 6x6 (${await dataset('board')})`);
  await page.selectOption('#board-select', 'expedition');
  await page.click('#new-game'); await idle();
  check((await dataset('board')) === '9x9', `expedition board shows 9x9 (${await dataset('board')})`);
  check((await dataset('explorer')) !== '', 'expedition astronaut is shown after a new mission');

  // 5. Errors.
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} finally {
  await browser.close();
}
if (failures) { console.log(`V1: ${failures} check(s) failed`); process.exit(1); }
console.log('V1: all checks passed');
