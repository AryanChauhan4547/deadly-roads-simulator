import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try {
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) break; } catch {} await wait(500); }
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errors = [];
  for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await wait(2000);
    await page.evaluate(() => document.querySelector('[data-testid="btn-mission-cargo"]').click());
    await page.waitForSelector('[data-testid="mobile-touch-controls"]', { timeout: 180000, state: 'attached' });
    await wait(3000);
    const before = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.().vehicle?.speedKmh);
    // Hold GAS via touchscreen tap-and-hold simulation: dispatch touch events on button
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="touch-throttle"]');
      const t = new Touch({ identifier: 1, target: el, clientX: 10, clientY: 10 });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], changedTouches: [t], bubbles: true, cancelable: true }));
    });
    await wait(8000);
    const during = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return { speedKmh: s?.vehicle?.speedKmh, preset: s?.performance, gasActive: document.querySelector('[data-testid="touch-throttle"]')?.className };
    });
    await page.screenshot({ timeout: 120000, path: `docs/graphics-overhaul/screenshots/mobile-${vp.name}.png` });
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="touch-throttle"]');
      const t = new Touch({ identifier: 1, target: el, clientX: 10, clientY: 10 });
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t], bubbles: true, cancelable: true }));
    });
    console.log(vp.name, JSON.stringify({ before, ...during }));
    await ctx.close();
  }
  console.log('errors', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
} finally { server.kill(); }
