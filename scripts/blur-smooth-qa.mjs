// Blur/smooth QA: Retina DPR2, same spot/preset before vs after.
// Usage: node scripts/blur-smooth-qa.mjs <before|after> [levels]
// SwiftShader CPU raster != Mac GPU; hardwareScaling/effective ratio are
// the sharpness evidence, FPS here is NOT a Mac claim.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const tag = process.argv[2] || 'after';
const doLevels = process.argv[3] === 'levels';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'], { stdio: 'ignore' });
const errors = [];
try {
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) break; } catch {} await wait(500); }
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const levels = doLevels
    ? ['himalayan-pass', 'autumn-forest', 'desert-canyon', 'monsoon-valley', 'snow-summit', 'night-ridge', 'border-checkpoint']
    : ['himalayan-pass'];
  for (const level of levels) {
    const page = await browser.newPage(doLevels ? { viewport: { width: 800, height: 450 } } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push(level + ': ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(level + ': ' + m.text()); });
    await page.goto(`http://127.0.0.1:4173/?level=${level}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.evaluate(() => document.querySelector('[data-testid="btn-free-roam"]').click());
    await wait(3000);
    await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      d.setGraphicsPreset('Medium');
      d.placeVehicleForTest('seg-main-01', 0.02, 0);
    });
    await wait(doLevels ? 2500 : 9000);
    const snap = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
      const c = document.querySelector('[data-testid="game-canvas"]');
      return {
        perf: s.performance,
        canvas: { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight, dpr: window.devicePixelRatio },
        effectiveRatio: +(c.width / c.clientWidth).toFixed(3),
      };
    });
    if (level === 'himalayan-pass' && !doLevels) {
      await page.screenshot({ timeout: 120000, path: `docs/graphics-overhaul/screenshots/blur-${tag}-retina-medium.png` });
      await page.screenshot({ timeout: 120000, path: `docs/graphics-overhaul/screenshots/blur-${tag}-closeup.png`, clip: { x: 440, y: 300, width: 400, height: 320 } });
    }
    // Steering/dashboard/AI regression after the shot (damage can't pollute it).
    const drive = await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      const yaw = (q) => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
      const y0 = yaw(d.getSnapshot().playerPose.rotationQuat);
      d.setVehicleInputOverride({ throttle: 0.65, brake: 0, steer: 0.55 });
      d.advanceSimulationForTest(4);
      const s1 = d.getSnapshot();
      d.setVehicleInputOverride({ throttle: 0.4, brake: 0, steer: -0.55 });
      d.advanceSimulationForTest(4);
      d.setVehicleInputOverride({ throttle: 0, brake: 1, steer: 0 });
      d.advanceSimulationForTest(3);
      d.setVehicleInputOverride(null);
      const s2 = d.getSnapshot();
      return {
        yawDeltaDeg: +(((yaw(s1.playerPose.rotationQuat) - y0) * 180) / Math.PI).toFixed(1),
        speedAfterSteer: +s1.vehicle.speedKmh.toFixed(1),
        dashRpm: Math.round(s1.vehicle.rpm ?? 0),
        seg: s2.playerPose.segmentId, ai: s2.aiVehicles?.length ?? null,
      };
    });
    console.log(level, JSON.stringify({ drive, ...snap }));
    await page.close();
  }
  console.log('errors', JSON.stringify(errors.slice(0, 10)), 'count', errors.length);
  await browser.close();
} finally { server.kill(); }
console.log('DONE');
