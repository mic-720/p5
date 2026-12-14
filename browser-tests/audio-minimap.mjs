import { launchOptions } from './launch.mjs';
// Minimap, sound and caption acceptance check (browser). Uses the Classic 3x3 board: start (0,0), barrier (1,1), core (2,0), exit (2,2).
//  1. The minimap is painted: the astronaut's cell is white, and it follows the confirmed position.
//  2. The minimap shows the energy core until it is collected, then reports 0 cores left.
//  3. Sound events follow server-confirmed changes: start, move, impact (a blocked move), core, won (data-last-sfx).
//  4. Captions show each Mission Control message: start, blocked, core and won.
//  5. A blocked move (barrier) plays the blocked sound, shows its caption and costs nothing.
//  6. Mute all silences the sound, is saved in this browser, and persists after reload.
//  7. The page has no spoken voice: no speech engine is used, and the game plays with none present.
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/audio-minimap.mjs http://127.0.0.1:5055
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
const check = (condition, message) => {
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} AM: ${message}`);
  if (!condition) failures += 1;
};

// Fails the run if the page ever tries to use a speech engine.
const NO_SPEECH_ENGINE = () => {
  window.__speechCalls = 0;
  const count = () => { window.__speechCalls += 1; };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: count, cancel: count, getVoices: () => [] } });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; count(); } };
};

const browser = await chromium.launch(launchOptions());
const ignore = (text) => /status of 409|status of 404|409/.test(text);
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(NO_SPEECH_ENGINE);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !ignore(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() === 404 && !/\/favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`HTTP 404 ${r.url()}`); });

  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { document.querySelector('.sound-panel').open = true; }); // the sound settings sit in a collapsed panel
  const sfx = () => page.evaluate(() => document.body.dataset.lastSfx ?? '');
  const position = () => page.locator('[data-field="position"]').textContent();
  const minimapPos = () => page.locator('#minimap').getAttribute('data-position');
  const minimapCores = () => page.locator('#minimap').getAttribute('data-cores');
  const caption = () => page.locator('#caption').textContent();
  const busyDone = () => page.waitForSelector('#busy', { state: 'hidden' });
  const act = async (direction, expectedPosition) => {
    await page.locator(`[data-direction="${direction}"]`).click();
    await busyDone();
    if (expectedPosition) await page.waitForFunction((p) => document.querySelector('[data-field="position"]').textContent === p, expectedPosition, { timeout: 3000 }).catch(() => {});
  };

  await page.locator('#new-game').click();
  await busyDone();
  await page.waitForFunction(() => document.querySelector('[data-field="position"]').textContent === '(0,0)', null, { timeout: 3000 }).catch(() => {});

  // 1 and 2: minimap follows the server position and core state.
  check(await minimapPos() === '0,0', 'minimap starts at the astronaut position (0,0)');
  check(await minimapCores() === '1', 'minimap shows one energy core before collection');
  const centre = await page.evaluate(() => {
    const px = document.querySelector('#minimap').getContext('2d').getImageData(40, 40, 1, 1).data; // centre of cell (0,0)
    return [px[0], px[1], px[2]];
  });
  check(centre.every((v) => v > 200), `minimap paints the astronaut cell white (rgb ${centre.join(',')})`);
  check(await sfx() === 'start', 'start sound plays on a new mission');
  check(await caption().then((t) => t.includes('Mission started.')), 'the caption shows the start message');

  // 3: a move plays the move sound and updates the minimap.
  await act('east', '(1,0)');
  check(await position() === '(1,0)', 'East moves the astronaut to (1,0)');
  check(await minimapPos() === '1,0', 'minimap follows the move to (1,0)');
  check(await sfx() === 'move', 'a move plays the move sound');

  // 4 and 5: a blocked move (barrier at 1,1) plays the blocked sound and shows its caption; no move is spent.
  await act('south');
  check(await position() === '(1,0)', 'South into the barrier leaves the astronaut at (1,0)');
  check(await page.locator('#error').textContent().then((t) => t.includes('ILLEGAL_ACTION')), 'the server rejects the blocked move (ILLEGAL_ACTION)');
  check(await sfx() === 'impact', 'a blocked move plays the impact sound (collision feedback)');
  check(await caption().then((t) => t.includes('Route obstructed.')), 'the caption shows the blocked message');

  // 4: collecting the core plays the core sound and updates the caption and minimap.
  await act('east', '(2,0)');
  check(await position() === '(2,0)', 'East moves the astronaut onto the energy core (2,0)');
  check(await minimapCores() === '0', 'minimap reports 0 cores after collection');
  check(await sfx() === 'core', 'collecting the core plays the core sound');
  check(await caption().then((t) => t.includes('Energy core secured.')), 'the caption shows the core message');

  // 4: winning plays the win sound and shows the completion caption.
  await act('south', '(2,1)');
  await act('south', '(2,2)');
  await page.waitForFunction(() => document.querySelector('#outcome')?.dataset.status === 'won', null, { timeout: 3000 }).catch(() => {});
  check(await page.locator('#outcome').getAttribute('data-status') === 'won', 'the mission is won by the server');
  check(await sfx() === 'won', 'the win plays the win sound');
  check(await caption().then((t) => t.includes('Extraction successful.')), 'the caption shows the completion message');

  // 6: mute all is saved, silences the sound, and persists after reload.
  await page.locator('#mute-all').check();
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('ate.audio')).muted) === true, 'mute all is saved in this browser');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { document.querySelector('.sound-panel').open = true; });
  check(await page.locator('#mute-all').isChecked() === true, 'mute all survives a reload');
  check(await page.locator('#board-select').inputValue() === 'reference', 'the game is still on the Classic board after reload');
  check(await page.evaluate(() => document.body.dataset.sfxCount || '0') === '0', 'no sound event plays on reload (a restored session is silent)');

  // 7: the page never used a speech engine.
  check(await page.evaluate(() => window.__speechCalls) === 0, 'no speech engine was used');
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
} finally {
  await browser.close();
}

console.log(failures ? `AM: ${failures} check(s) failed` : 'AM: all checks passed');
process.exit(failures ? 1 : 0);
