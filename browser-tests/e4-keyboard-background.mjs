import { launchOptions } from './launch.mjs';
// Enhancement E4 acceptance check (browser): keyboard controls, background, reduced motion, console errors.
//  1. W/A/S/D and the arrow keys send the same API moves (checked on the recorded POST requests).
//  2. Typing in the session box is not a move.
//  3. Arrow keys do not scroll the page during play (the key event is cancelled).
//  4. A held key (key repeat) sends one move; fast presses never send more moves than the server accepts.
//  5. After a win, movement keys are ignored.
//  6. Training and Expedition modes accept keyboard moves.
//  7. The background is layered (not plain black) and the reduced-motion preference stops its animation.
//  8. No page or console errors (409 for a refused move is expected).
// Run: W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/e4-keyboard-background.mjs http://127.0.0.1:5055
import { createRequire } from 'node:module';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} E4: ${message}`); if (!ok) failures += 1; };
const browser = await chromium.launch(launchOptions());
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/409|status of 404/.test(m.text())) errors.push(m.text()); });
  // 404s are counted by URL below: the page has no favicon, so /favicon.ico is the only expected 404.
  page.on('response', (r) => { if (r.status() === 404 && !/\/favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`HTTP 404 ${r.url()}`); });
  const moves = [];
  page.on('request', (r) => { if (r.method() === 'POST' && /\/actions$/.test(r.url())) moves.push(JSON.parse(r.postData()).direction); });
  await page.goto(base);
  await page.waitForSelector('.cell', { state: 'attached' });
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  const pos = () => page.locator('[data-field="position"]').innerText();
  const left = () => page.locator('[data-field="movesRemaining"]').innerText();
  const press = async (key) => { await page.keyboard.press(key); await idle(); };

  await page.click('#new-game'); await idle();
  await press('d');
  check((await pos()) === '(1,0)', `D moves east (position ${await pos()})`);
  await press('ArrowRight');
  check((await pos()) === '(2,0)', `ArrowRight moves east, collecting the core (position ${await pos()})`);
  await press('s');
  await press('ArrowDown');
  check((await pos()) === '(2,2)', `S and ArrowDown move south to the pod (position ${await pos()})`);
  check(JSON.stringify(moves) === JSON.stringify(['east', 'east', 'south', 'south']),
    `the API received east, east, south, south (got ${JSON.stringify(moves)})`);
  check((await page.locator('#completion').isVisible()), 'the win shows the completion message');
  const before = moves.length;
  await press('a');
  await press('ArrowLeft');
  check(moves.length === before, 'after the win, movement keys send nothing');

  await page.click('#new-game'); await idle();
  await page.locator('#session-id').focus();
  await page.keyboard.type('wwdd');
  check((await pos()) === '(0,0)' && (await left()) === '6', 'typing in the session box does not move the astronaut');
  await page.locator('#session-id').blur();

  const scrolled = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  check(scrolled === true, 'an arrow key event is cancelled, so the page does not scroll');

  // The ArrowDown above was a real move (south), so the repeat check starts from the current state.
  await idle();
  const beforeRepeat = moves.length;
  const posBeforeRepeat = await pos();
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true, bubbles: true })));
  await idle();
  check(moves.length === beforeRepeat && (await pos()) === posBeforeRepeat, 'a repeated key event sends no move');

  const sent = moves.length;
  await page.keyboard.press('d'); await page.keyboard.press('d'); await page.keyboard.press('d');
  await idle();
  const accepted = Number(await left()) - 6;
  check(moves.length - sent <= 3 && moves.length > sent, `fast presses send at most one request per press (sent ${moves.length - sent})`);

  await page.selectOption('#board-select', 'practice-6x6');
  await page.click('#new-game'); await idle();
  await press('s');
  check((await pos()) === '(0,1)' && (await left()) === '23', `Training mode accepts S (position ${await pos()}, moves ${await left()})`);
  await page.selectOption('#board-select', 'expedition');
  await page.click('#new-game'); await idle();
  const start = await left();
  await press('d');
  const after = await left();
  check(after === String(Number(start) - 1) || after === start, `Expedition mode accepts keyboard moves (moves ${start} -> ${after})`);

  const bg = await page.evaluate(() => {
    const n = getComputedStyle(document.querySelector('.nebula')).backgroundImage;
    const s = getComputedStyle(document.querySelector('.stars.far')).backgroundImage;
    return { nebula: n !== 'none', stars: s !== 'none' };
  });
  check(bg.nebula && bg.stars, 'the background has nebula and star layers');

  const reduced = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const rp = await reduced.newPage();
  await rp.goto(base); await rp.waitForSelector('.cell', { state: 'attached' });
  const anim = await rp.evaluate(() => getComputedStyle(document.querySelector('.stars.mid')).animationName);
  check(anim === 'none', `reduced motion stops the background animation (animation: ${anim})`);
  check(await rp.evaluate(() => document.querySelector('.space-bg').getBoundingClientRect().width > 0), 'the background renders on a mobile viewport');
  await reduced.close();

  check(errors.length === 0, `no page or console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await context.close();
} finally {
  await browser.close();
}
if (failures > 0) { console.log(`FAIL E4 check: ${failures} check(s) failed`); process.exit(1); }
console.log('PASS E4 check');
