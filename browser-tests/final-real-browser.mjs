// Final verification (real browser): planet and background, WebGL renderer, astronaut movement,
// energy core collection, barrier collision, escape pod activation and win, and all three board sizes.
// Run with a real Chrome and its GPU driver:
//   W5_CHROME=/opt/google/chrome/chrome W5_REAL_GPU=1 W5_HEADED=1 W5_SHOTS=<folder> \
//     node browser-tests/final-real-browser.mjs http://127.0.0.1:<port>
// Without W5_CHROME the supplied Chromium is used; without W5_REAL_GPU it uses SwiftShader (software).
// Each check prints ok or FAIL. The GPU lines report what the browser actually said; nothing is assumed.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { mkdirSync } from 'node:fs';
import { launchOptions } from './launch.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');
const shots = process.env.W5_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`); if (!ok) failures += 1; };
const info = (message) => console.log(`  info ${message}`);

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

const browser = await chromium.launch({ ...launchOptions(), headless: !process.env.W5_HEADED });
try {
  console.log(`browser: Chrome ${browser.version()}`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(base);
  await page.waitForSelector('#scene3d[data-ready="1"]', { timeout: 30000 });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const dataset = (key) => page.evaluate((k) => document.querySelector('#scene3d').dataset[k], key);
  const field = (name) => page.locator(`[data-field="${name}"]`).innerText();
  const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };
  const waitExplorer = (value) => page.waitForFunction((v) => document.querySelector('#scene3d').dataset.explorer === v, value, { timeout: 8000 }).then(() => true, () => false);
  const key = async (k) => { await page.keyboard.press(k); await idle(); };

  // 1. GPU and WebGL, as the browser reports them.
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return { webgl: false };
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl: true,
      version: g.getParameter(g.VERSION),
      vendor: ext ? g.getParameter(ext.UNMASKED_VENDOR_WEBGL) : g.getParameter(g.VENDOR),
      renderer: ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER),
    };
  });
  info(`WebGL: ${JSON.stringify(gl)}`);
  const software = /swiftshader|llvmpipe|software/i.test(gl.renderer ?? '');
  info(`renderer is ${software ? 'a SOFTWARE renderer' : 'NOT a software renderer (driver-backed)'}`);
  check(gl.webgl === true, 'WebGL is available and the 3D view is ready');
  check((await dataset('engine')) === 'three.js r187', `Three.js renders (engine ${await dataset('engine')})`);

  // 2. Background and planet, measured on painted pixels.
  await page.evaluate(() => { document.querySelector('.app').style.visibility = 'hidden'; });
  await page.waitForTimeout(200);
  const planet = await page.locator('.planet').boundingBox();
  const at = { x: Math.round(planet.x + planet.width * 0.5), y: Math.round(planet.y + planet.height * 0.5) };
  const { r, g, b } = pixelOf(await page.screenshot({ clip: { x: at.x, y: at.y, width: 1, height: 1 } }));
  check(0.3 * r + 0.59 * g + 0.11 * b > 70, `planet is painted behind the station (pixel rgb ${r},${g},${b})`);
  await page.evaluate(() => { document.querySelector('.app').style.visibility = ''; });

  // 3. Classic 3x3: start, keyboard movement, core collection.
  await page.click('#new-game'); await idle();
  check((await dataset('explorer')) === '0,0' && (await dataset('cores')) === '1', 'classic mission: astronaut at (0,0), one energy core');
  await page.locator('#scene3d').hover();
  await key('ArrowRight');
  check(await waitExplorer('1,0'), 'arrow-right moves the astronaut east to (1,0)');
  await shot('01-desktop-start');
  await key('d');
  check(await waitExplorer('2,0'), 'D moves the astronaut east to (2,0)');
  await page.waitForTimeout(60);
  await shot('02-core-pickup-animation');
  await page.waitForTimeout(900);
  check((await dataset('cores')) === '0', 'the energy core is collected and removed from the 3D view');

  // 4. Barrier collision on the 3x3 board: a blocked move costs nothing and is shown as refused.
  await page.click('#new-game'); await idle();
  await key('s');
  check(await waitExplorer('0,1'), 'S moves to (0,1)');
  await key('d');
  const refused = (await page.locator('#error').innerText().catch(() => '')).toLowerCase();
  check(refused.includes('barrier') && (await field('position')) === '(0,1)', `moving into the barrier at (1,1) is refused and changes nothing ("${refused.slice(0, 70)}")`);
  check((await dataset('explorer')) === '0,1', 'the 3D astronaut stays on (0,1) after the refused move');
  await shot('03-barrier-refused');

  // 5. Win: escape pod activation and win animation.
  await page.click('#new-game'); await idle();
  for (const k of ['d', 'd', 's', 's']) await key(k);
  check((await dataset('status')) === 'won', `win: status "won" (${await dataset('status')})`);
  check((await page.locator('#outcome').innerText()).includes('Mission complete'), 'win: completion banner shown ("Mission complete")');
  await page.waitForTimeout(400);
  await shot('04-win-early');
  await page.waitForTimeout(1500);
  await shot('05-win-pod-activated');

  // 6. Training 6x6: board, movement and a barrier.
  await page.selectOption('#board-select', 'practice-6x6');
  await page.click('#new-game'); await idle();
  check((await dataset('board')) === '6x6', `training board is 6x6 (${await dataset('board')})`);
  await key('s');
  check(await waitExplorer('0,1'), '6x6: S moves to (0,1)');
  await page.click('#new-game'); await idle();
  await key('d');
  const refused6 = (await page.locator('#error').innerText().catch(() => '')).toLowerCase();
  check(refused6.includes('barrier') && (await field('position')) === '(0,0)', '6x6: east from (0,0) hits the barrier at (1,0) and is refused');
  await shot('06-training-6x6');

  // 7. Expedition 9x9: a fresh map, and a legal move on it.
  await page.selectOption('#board-select', 'expedition');
  await page.click('#new-game'); await idle();
  check((await dataset('board')) === '9x9', `expedition board is 9x9 (${await dataset('board')})`);
  const start = await field('position');
  let moved = false;
  for (const k of ['s', 'd', 'w', 'a']) {
    await key(k);
    if ((await field('position')) !== start) { moved = true; break; }
  }
  check(moved, `expedition: a legal move changes the position (from ${start})`);
  await shot('07-expedition-9x9');

  // 8. Frame rate in the real browser, measured over three seconds with the 9x9 board on screen.
  const fps = await page.evaluate(() => new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const f = () => { n += 1; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else resolve(n / 3); };
    requestAnimationFrame(f);
  }));
  info(`measured frame rate on the 9x9 board: ${fps.toFixed(1)} fps (requestAnimationFrame, 3 s)`);

  // Expected: a refused move answers 409 (the game's contract); the page has no icon, so /favicon.ico is 404.
  const expected = (e) => /status of 409/.test(e) || /status of 404/.test(e) || /^HTTP 409 \/api\/sessions\/[0-9a-f]+\/actions$/.test(e);
  const unexpected = errors.filter((e) => !expected(e));
  info(`expected responses seen: ${errors.filter(expected).length} (refused moves 409, missing /favicon.ico 404)`);
  check(unexpected.length === 0, `no unexpected page, console or HTTP errors${unexpected.length ? `: ${unexpected.slice(0, 5).join(' | ')}` : ''}`);
} finally {
  await browser.close();
}
console.log(failures ? `final real-browser: ${failures} check(s) failed` : 'final real-browser: all checks passed');
process.exit(failures ? 1 : 0);
