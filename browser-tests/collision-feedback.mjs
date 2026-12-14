import { launchOptions } from './launch.mjs';
// Collision feedback acceptance check (browser). Classic 3x3 board: start (0,0), barrier (1,1), core (2,0), exit (2,2).
// Path used: W (boundary), N (boundary), S, S, S (boundary), E, E, E (boundary) to (2,2), N to (2,1), W (barrier).
//  1. Each refused move changes nothing: position, moves and score stay the same.
//  2. Each refused move gives exactly one sound, one 3D impact and one shake (not one per frame or per key).
//  3. Boundary refusals on all four sides say "Boundary reached!"; the barrier says "Obstacle detected!".
//  4. Mute: the refusal is counted but reported as not audible; the HUD note still shows.
//  5. Reduced motion: no camera shake; the flash, sound and HUD note still happen.
//  6. Cooldown: a second reaction within 350 ms is suppressed; one after the cooldown is not.
// Run (server must be running, see README.md):
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/collision-feedback.mjs http://127.0.0.1:5055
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
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} CF: ${message}`);
  if (!condition) failures += 1;
};
const ignore = (text) => /status of 409|status of 404|409/.test(text);
const COOLDOWN_GAP = 450; // wait longer than the 350 ms cooldown between separate refusals

const browser = await chromium.launch(launchOptions());
try {
  // ---- Context A: normal motion ----
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !ignore(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() === 404 && !/\/favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`HTTP 404 ${r.url()}`); });
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { document.querySelector('.sound-panel').open = true; });
  await page.locator('#new-game').click();
  await page.waitForSelector('#busy', { state: 'hidden' });

  const field = (name) => page.locator(`[data-field="${name}"]`).textContent();
  const snapshot = () => page.evaluate(() => ({
    sfx: Number(document.body.dataset.sfxCount || 0),
    impacts: Number(document.querySelector('#scene3d').dataset.impacts || 0),
    shakes: Number(document.querySelector('#scene3d').dataset.shakes || 0),
    kind: document.querySelector('#scene3d').dataset.impactKind || '',
    lastSfx: document.body.dataset.lastSfx || '',
    note: document.querySelector('#impact-note').hidden ? '' : document.querySelector('#impact-note').textContent,
    audible: document.body.dataset.sfxAudible || '',
  }));
  const state = async () => ({ pos: await field('position'), moves: await field('movesRemaining'), score: await field('score') });

  // Makes one refused move and checks its effects. Returns nothing; records checks.
  async function refuse(direction, label, expectKind, expectNote) {
    await page.waitForTimeout(COOLDOWN_GAP);
    const before = await state();
    const counts = await snapshot();
    await page.locator(`[data-direction="${direction}"]`).click();
    await page.waitForSelector('#busy', { state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('#error').hidden === false, null, { timeout: 3000 }).catch(() => {});
    const after = await state();
    const now = await snapshot();
    check(await page.locator('#error').textContent().then((t) => t.includes('ILLEGAL_ACTION')), `${label}: the server refuses the move (ILLEGAL_ACTION)`);
    check(after.pos === before.pos && after.moves === before.moves && after.score === before.score,
      `${label}: position ${after.pos}, moves ${after.moves}, score ${after.score} unchanged`);
    check(now.sfx - counts.sfx === 1, `${label}: exactly one sound (${now.sfx - counts.sfx})`);
    check(now.lastSfx === 'impact', `${label}: the sound is the impact sound (${now.lastSfx})`);
    check(now.impacts - counts.impacts === 1, `${label}: exactly one 3D impact (${now.impacts - counts.impacts})`);
    check(now.shakes - counts.shakes === 1, `${label}: exactly one camera shake (${now.shakes - counts.shakes})`);
    check(now.kind === expectKind, `${label}: the 3D impact kind is ${expectKind} (${now.kind})`);
    check(now.note === expectNote, `${label}: HUD note says "${expectNote}" (got "${now.note}")`);
    return now;
  }

  // Start: (0,0). Two boundary sides from the corner.
  const start = await state();
  check(start.pos === '(0,0)' && start.moves === '6' && start.score === '0', `new mission starts at (0,0) with 6 moves and score 0 (${start.pos}, ${start.moves}, ${start.score})`);
  await refuse('west', 'west boundary', 'boundary', 'Boundary reached!');
  await refuse('north', 'north boundary', 'boundary', 'Boundary reached!');

  // South boundary: S, S to (0,2), then S is refused.
  for (const dir of ['south', 'south']) { await page.locator(`[data-direction="${dir}"]`).click(); await page.waitForSelector('#busy', { state: 'hidden' }); }
  check(await field('position') === '(0,2)', 'two South moves reach (0,2)');
  await refuse('south', 'south boundary', 'boundary', 'Boundary reached!');

  // East boundary: E, E to (2,2), then E is refused.
  for (const dir of ['east', 'east']) { await page.locator(`[data-direction="${dir}"]`).click(); await page.waitForSelector('#busy', { state: 'hidden' }); }
  check(await field('position') === '(2,2)', 'two East moves reach (2,2)');
  await refuse('east', 'east boundary', 'boundary', 'Boundary reached!');

  // Barrier: N to (2,1), then W into the barrier at (1,1).
  await page.locator('[data-direction="north"]').click(); await page.waitForSelector('#busy', { state: 'hidden' });
  check(await field('position') === '(2,1)', 'North moves to (2,1)');
  await refuse('west', 'barrier (1,1)', 'obstacle', 'Obstacle detected!');
  check(await page.locator('#caption').textContent().then((t) => t.includes('Route obstructed.')), 'the Mission Control caption still shows for a refusal');

  // 6: cooldown. Two reactions inside 350 ms: only the first fires. After the cooldown, one fires again.
  const cooldown = await page.evaluate(async () => {
    const m = await import('./collision.js');
    m.resetCollisionCooldown();
    const a = m.reportCollision({ direction: 'west', message: 'A barrier blocks that way.', now: 1000 });
    const b = m.reportCollision({ direction: 'west', message: 'A barrier blocks that way.', now: 1200 });
    const c = m.reportCollision({ direction: 'west', message: 'A barrier blocks that way.', now: 1400 });
    m.resetCollisionCooldown();
    return [a, b, c];
  });
  check(cooldown[0] === true && cooldown[1] === false && cooldown[2] === true,
    `cooldown: first reaction fires, the one 200 ms later is suppressed, the one 400 ms later fires (${cooldown.join(', ')})`);

  // 4: mute. The refusal is counted, reported as not audible, and the HUD note still shows.
  await page.evaluate(() => { document.querySelector('.sound-panel').open = true; });
  check(await snapshot().then((s) => s.audible) === '1', 'before muting, the sound would be audible (audio unlocked)');
  await page.locator('#mute-all').check();
  await page.waitForTimeout(COOLDOWN_GAP);
  const beforeMuted = await snapshot();
  await page.locator('[data-direction="west"]').click(); await page.waitForSelector('#busy', { state: 'hidden' });
  const muted = await snapshot();
  check(muted.sfx - beforeMuted.sfx === 1, 'muted: the refusal still registers one sound event');
  check(muted.audible === '0', 'muted: the sound is reported as not audible');
  check(muted.note === 'Obstacle detected!', 'muted: the HUD note still shows (the astronaut is at (2,1), so West hits the barrier)');
  await page.locator('#mute-all').uncheck();

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();

  // ---- Context B: reduced motion ----
  const reduced = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const rp = await reduced.newPage();
  await rp.emulateMedia({ reducedMotion: 'reduce' });
  const rErrors = [];
  rp.on('pageerror', (e) => rErrors.push(e.message));
  rp.on('console', (m) => { if (m.type() === 'error' && !ignore(m.text())) rErrors.push(m.text()); });
  await rp.goto(base);
  await rp.waitForFunction(() => document.querySelector('#scene3d')?.dataset.ready === '1', null, { timeout: 5000 }).catch(() => {});
  await rp.locator('#new-game').click();
  await rp.waitForSelector('#busy', { state: 'hidden' });
  const rBefore = await rp.evaluate(() => ({ sfx: Number(document.body.dataset.sfxCount || 0), impacts: Number(document.querySelector('#scene3d').dataset.impacts || 0) }));
  await rp.locator('[data-direction="west"]').click(); await rp.waitForSelector('#busy', { state: 'hidden' });
  const rAfter = await rp.evaluate(() => ({
    sfx: Number(document.body.dataset.sfxCount || 0),
    impacts: Number(document.querySelector('#scene3d').dataset.impacts || 0),
    shakes: document.querySelector('#scene3d').dataset.shakes || '0',
    note: document.querySelector('#impact-note').hidden ? '' : document.querySelector('#impact-note').textContent,
  }));
  check(rAfter.shakes === '0', 'reduced motion: no camera shake');
  check(rAfter.impacts - rBefore.impacts === 1, 'reduced motion: the flash still happens (one impact)');
  check(rAfter.sfx - rBefore.sfx === 1, 'reduced motion: the sound still happens (one event)');
  check(rAfter.note === 'Boundary reached!', 'reduced motion: the HUD note still shows');
  check(await rp.locator('[data-field="position"]').textContent() === '(0,0)', 'reduced motion: the astronaut stays at (0,0)');
  check(rErrors.length === 0, `reduced motion: no page errors${rErrors.length ? `: ${rErrors.join(' | ')}` : ''}`);
  await reduced.close();
} finally {
  await browser.close();
}

console.log(failures ? `CF: ${failures} check(s) failed` : 'CF: all checks passed');
process.exit(failures ? 1 : 0);
