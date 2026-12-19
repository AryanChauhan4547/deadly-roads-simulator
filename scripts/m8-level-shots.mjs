import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// M8 Track B level evidence: boots each level via ?level=, screenshots the
// menu (level select) and gameplay at a signature spot, drives briefly and
// reports speed/perf/errors. SwiftShader headless — not GPU performance.
const LEVELS = [
  ['border-checkpoint', 'seg-main-03', 0.44],
  ['desert-canyon', 'seg-main-02', 0.3],
  ['snow-summit', 'seg-main-02', 0.3],
  ['monsoon-valley', 'seg-main-02', 0.22],
  ['autumn-forest', 'seg-main-02', 0.3],
  ['night-ridge', 'seg-main-02', 0.3],
];
const only = process.argv.slice(2);
const levels = only.length ? LEVELS.filter(([id]) => only.includes(id)) : LEVELS;
mkdirSync('docs/graphics-overhaul/screenshots', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
try {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) break; } catch {}
    await wait(500);
  }
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  for (const [levelId, segmentId, sNorm] of levels) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:4173/?level=${levelId}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await wait(5000);
    if (levelId === levels[0][0]) {
      await page.evaluate(() => document.querySelector('[data-testid="level-border-checkpoint"]')?.scrollIntoView({ block: 'center' }));
      await wait(800);
      await page.screenshot({ timeout: 180000, path: 'docs/graphics-overhaul/screenshots/m8-level-menu.png' });
    }
    await page.evaluate(() => document.querySelector('[data-testid="btn-free-roam"]').click());
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 180000, state: 'attached' });
    await wait(2500);
    await page.evaluate(([seg, s]) => window.__DEADLY_ROADS_DEBUG__?.placeVehicleForTest(seg, s), [segmentId, sNorm]);
    await wait(9000); // chunk streaming at the signature spot (SwiftShader)
    await page.keyboard.down('w');
    await wait(9000);
    const snap = await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return d ? {
        speedKmh: Math.round(d.vehicle.speedKmh * 10) / 10,
        headlights: d.vehicle.headlights,
        weather: d.weather.id,
        timeOfDayHours: Math.round(d.weather.timeOfDayHours * 100) / 100,
        altitudeM: Math.round(d.playerPose.worldPos.y),
        segmentId: d.playerPose.segmentId,
        perf: d.performance,
        bootedLevel: localStorage.getItem('dr-last-booted-level'),
      } : null;
    });
    await page.screenshot({ timeout: 180000, path: `docs/graphics-overhaul/screenshots/m8-level-${levelId}.png` });
    await page.keyboard.up('w');
    // Deterministic drive proof (SwiftShader real-time stepping is capped):
    // 8 simulated seconds at full throttle from the signature spot.
    snap.drive = await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      const before = d.getSnapshot();
      d.setVehicleInputOverride({ throttle: 1, brake: 0, steer: 0 });
      d.advanceSimulationForTest(8);
      d.setVehicleInputOverride(null);
      const after = d.getSnapshot();
      const dx = after.playerPose.worldPos.x - before.playerPose.worldPos.x;
      const dz = after.playerPose.worldPos.z - before.playerPose.worldPos.z;
      return {
        movedM: Math.round(Math.hypot(dx, dz) * 10) / 10,
        speedKmh: Math.round(after.vehicle.speedKmh * 10) / 10,
        headlights: after.vehicle.headlights,
      };
    });
    results.push({ levelId, snap, errors: errors.slice(0, 5) });
    console.log(JSON.stringify(results[results.length - 1]));
    await page.close();
  }
  await browser.close();
} finally {
  server.kill();
}
console.log('DONE', results.length, 'levels');
