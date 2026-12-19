import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';

// Usage: node scripts/driver-view-shots.mjs <prefix> [day|night]
// Captures truck + bus driver-seat (cab) screenshots at 1280x720.
const prefix = process.argv[2] ?? 'driver';
const night = process.argv[3] === 'night';
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try {
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) break; } catch {} await wait(500); }
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errors = [];
  for (const mission of ['cargo', 'passenger']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(`[data-testid="btn-mission-${mission}"]`, { timeout: 120000 });
    await wait(3000);
    await page.evaluate((id) => document.querySelector(`[data-testid="btn-mission-${id}"]`).click(), mission);
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 180000, state: 'attached' });
    await wait(4000);
    if (night) {
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__?.setTimeOfDay?.(21.5);
      });
      await page.keyboard.press('l'); // headlights if off
      await wait(2000);
    }
    // Cycle camera until cab mode.
    for (let i = 0; i < 8; i++) {
      const mode = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.().cameraMode);
      if (mode === 'cab') break;
      await page.keyboard.press('c');
      await wait(700);
    }
    const mode = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.().cameraMode);
    await page.keyboard.down('w');
    await wait(6000);
    await page.keyboard.down('d');
    await wait(1500);
    const snap = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return { cameraMode: s?.cameraMode, speedKmh: s?.vehicle?.speedKmh, steer: s?.vehicle?.steerAngleRad, perf: s?.performance };
    });
    await page.screenshot({ timeout: 180000, path: `docs/graphics-overhaul/screenshots/${prefix}-${mission === 'cargo' ? 'truck' : 'bus'}-cab${night ? '-night' : ''}.png` });
    await page.keyboard.up('d');
    await page.keyboard.up('w');
    console.log(mission, JSON.stringify({ mode, ...snap }));
    await page.close();
  }
  console.log('errors', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
} finally { server.kill(); }
