// Final verification (responsive, real browser): desktop, laptop, tablet (portrait and landscape) and mobile.
// For each size: no horizontal overflow, the board is on the first screen, no overlapping panels, HUD text is at
// least 12 px, and movement works (keyboard where there is a keyboard, a tap on touch sizes).
// Run with the same environment as final-real-browser.mjs (W5_CHROME, W5_REAL_GPU, W5_SHOTS).
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { launchOptions } from './launch.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:5055';
const browserDir = process.env.W5_BROWSER_DIR;
if (!browserDir) { console.error('Set W5_BROWSER_DIR to the supplied browser folder.'); process.exit(2); }
const require = createRequire(join(browserDir, 'package.json'));
const { chromium } = require('playwright');
const shots = process.env.W5_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const sizes = [
  { name: 'desktop-1920x1080', width: 1920, height: 1080, touch: false },
  { name: 'laptop-1366x768', width: 1366, height: 768, touch: false },
  { name: 'tablet-portrait-820x1180', width: 820, height: 1180, touch: true },
  { name: 'tablet-landscape-1180x820', width: 1180, height: 820, touch: true },
  { name: 'mobile-390x844', width: 390, height: 844, touch: true, mobile: true },
];

let failures = 0;
const check = (ok, message) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`); if (!ok) failures += 1; };

const browser = await chromium.launch({ ...launchOptions(), headless: !process.env.W5_HEADED });
try {
  console.log(`browser: Chrome ${browser.version()}`);
  for (const size of sizes) {
    console.log(`== ${size.name}`);
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      hasTouch: size.touch,
      isMobile: Boolean(size.mobile),
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409)/.test(m.text())) errors.push(m.text()); });
    await page.goto(base);
    await page.waitForSelector('#scene3d[data-ready="1"]', { timeout: 30000 });
    await page.click('#new-game');
    await page.waitForSelector('#busy', { state: 'hidden' });
    await page.waitForTimeout(600);

    const layout = await page.evaluate(() => {
      const rect = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
      const boxes = { topbar: rect('.topbar'), station: rect('.station'), moves: rect('.moves'), hud: rect('.hud'), modes: rect('.modes') };
      const overlaps = [];
      const names = Object.keys(boxes);
      for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) {
        const a = boxes[names[i]]; const b = boxes[names[j]];
        const w = Math.min(a.r, b.r) - Math.max(a.x, b.x);
        const h = Math.min(a.b, b.b) - Math.max(a.y, b.y);
        if (w > 2 && h > 2) overlaps.push(`${names[i]}/${names[j]} ${Math.round(w)}x${Math.round(h)}`);
      }
      const fonts = [...document.querySelectorAll('.hud dt, .hud dd, .hud p, .hud h2, .modes span, .moves button')]
        .map((el) => parseFloat(getComputedStyle(el).fontSize));
      return {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        boxes,
        overlaps,
        minFont: Math.min(...fonts),
        canvasReady: document.querySelector('#scene3d').dataset.ready,
        hudScrolls: document.querySelector('.hud').scrollHeight > document.querySelector('.hud').clientHeight + 1,
      };
    });
    const s = layout.boxes.station;
    console.log(`  info viewport ${layout.innerW}x${layout.innerH}; board box ${Math.round(s.w)}x${Math.round(s.h)} at (${Math.round(s.x)},${Math.round(s.y)}); HUD scrolls inside its panel: ${layout.hudScrolls}; smallest text ${layout.minFont}px`);
    check(layout.scrollW <= layout.innerW + 1, `no horizontal overflow (scroll width ${layout.scrollW}, viewport ${layout.innerW})`);
    check(layout.canvasReady === '1' && s.w >= 200 && s.h >= 200, 'the 3D board is rendered at a usable size');
    check(s.x >= -1 && s.r <= layout.innerW + 1 && s.y < layout.innerH * 0.9, 'the board starts within the first screen, inside the width');
    check(layout.overlaps.length === 0, `no overlapping panels${layout.overlaps.length ? `: ${layout.overlaps.join(', ')}` : ''}`);
    check(layout.minFont >= 12, `smallest text is ${layout.minFont}px (at least 12px)`);

    // Movement: a physical key where there is a keyboard, a tap on touch sizes.
    const pos = () => page.locator('[data-field="position"]').innerText();
    const before = await pos();
    if (size.touch) await page.tap('[data-direction="east"]'); else { await page.locator('#scene3d').hover(); await page.keyboard.press('ArrowRight'); }
    await page.waitForSelector('#busy', { state: 'hidden' });
    await page.waitForTimeout(400);
    const after = await pos();
    check(after !== before && after === '(1,0)', `${size.touch ? 'tapping East' : 'the right arrow key'} moves the astronaut (${before} -> ${after})`);
    if (shots) await page.screenshot({ path: join(shots, `${size.name}.png`), fullPage: false });
    check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failures ? `final responsive: ${failures} check(s) failed` : 'final responsive: all checks passed');
process.exit(failures ? 1 : 0);
