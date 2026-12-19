import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const server = spawn('npx', ['vite', 'preview', '--base=/deadly-roads-simulator/', '--port', '4173', '--host', '127.0.0.1', '--bypass-lock'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
try {
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:4173/deadly-roads-simulator/'); if (r.ok) break; } catch {} await wait(500); }
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errors = [];
  for (const vp of [{ name: 'landscape', width: 844, height: 390 }, { name: 'portrait', width: 390, height: 844 }].filter(v => !process.env.VP || v.name === process.env.VP)) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, userAgent: UA });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://127.0.0.1:4173/deadly-roads-simulator/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await wait(2500);
    const version = await page.evaluate(() => document.querySelector('[data-testid="app-version"]')?.textContent);
    await page.screenshot({ timeout: 120000, path: `docs/graphics-overhaul/screenshots/steering-menu-${vp.name}.png` });
    if (vp.name === 'landscape') {
      await page.evaluate(() => document.querySelector('[data-testid="btn-open-settings"]').click());
      await wait(1200);
      const steerOpts = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="settings-touch-steer"]')].map(e => e.getAttribute('data-testid')));
      console.log('settings steer options', JSON.stringify(steerOpts));
      await page.evaluate(() => document.querySelector('[data-testid="settings-touch-steer-wheel"]')?.scrollIntoView({ block: 'center' }));
      await wait(600);
      await page.screenshot({ timeout: 120000, path: 'docs/graphics-overhaul/screenshots/mobile2-settings-landscape.png' });
      await page.evaluate(() => document.querySelector('[data-testid="settings-close-btn"]').click());
      await wait(800);
    }
    await page.evaluate(() => document.querySelector('[data-testid="btn-mission-cargo"]').click());
    await page.waitForSelector('[data-testid="mobile-touch-controls"]', { timeout: 180000, state: 'attached' });
    await wait(4000);
    const snap = () => page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      const s = d?.getSnapshot?.();
      return {
        speedKmh: s?.vehicle?.speedKmh, gear: s?.vehicle?.gear, handbrake: s?.vehicle?.handbrake,
        throttle: s?.vehicle?.throttle, steer: s?.vehicle?.steerAngleRad,
        pos: s?.playerPose?.worldPos, preset: s?.activePreset, perf: s?.performance,
        render: d?.getRenderStats?.(),
        versionTouch: document.querySelector('[data-testid="app-version-touch"]')?.textContent,
      };
    });
    const before = await snap();
    const touch = (testid, type, id) => page.evaluate(([t, ty, i]) => {
      const el = document.querySelector(`[data-testid="${t}"]`);
      const touchObj = new Touch({ identifier: i, target: el, clientX: 10, clientY: 10 });
      el.dispatchEvent(new TouchEvent(ty, { touches: ty.endsWith('end') ? [] : [touchObj], changedTouches: [touchObj], bubbles: true, cancelable: true }));
    }, [testid, type, id]);
    // Multi-touch: GAS (id 1) + steer right (id 2) together, then deterministic sim advance.
    await touch('touch-throttle', 'touchstart', 1);
    await page.evaluate(() => { const el=document.querySelector('[data-testid="touch-steer-analog"]'); const r=el.getBoundingClientRect(); const t=new Touch({identifier:2,target:el,clientX:r.right-5,clientY:r.top+r.height/2}); el.dispatchEvent(new TouchEvent('touchstart',{touches:[t],changedTouches:[t],bubbles:true,cancelable:true})); });
    await wait(600);
    const gasActive = await page.evaluate(() => document.querySelector('[data-testid="touch-throttle"]')?.className);
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(6));
    const afterGas = await snap();
    await page.screenshot({ timeout: 120000, path: `docs/graphics-overhaul/screenshots/steering-drive-${vp.name}.png` });
    await touch('touch-throttle', 'touchend', 1);
    await page.evaluate(() => { const el=document.querySelector('[data-testid="touch-steer-analog"]'); const t=new Touch({identifier:2,target:el,clientX:0,clientY:0}); el.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[t],bubbles:true,cancelable:true})); });
    // Brake to stop + reverse.
    await touch('touch-brake', 'touchstart', 3);
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(10));
    const afterBrake = await snap();
    await touch('touch-brake', 'touchend', 3);
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    console.log(vp.name, JSON.stringify({
      version, preset: before.preset, drawCalls: before.perf?.drawCalls, fps: before.perf?.fps,
      frameMs: before.perf?.frameMs, hardwareScaling: before.perf?.hardwareScaling,
      activeMeshes: before.render?.activeMeshes, totalMeshes: before.render?.totalMeshes,
      byPrefix: before.render?.byPrefix, versionTouch: before.versionTouch, steerVisible: await page.evaluate(()=>!!document.querySelector('[data-testid="touch-steer-analog"]')), canvas: await page.evaluate(()=>{const c=document.querySelector('canvas');return c?[c.width,c.height]:null}),
      gasActive, speedBefore: before.speedKmh, speedAfterGas6s: afterGas.speedKmh,
      movedM: dist(before.pos, afterGas.pos), steerRad: afterGas.steer, handbrake: afterGas.handbrake,
      speedAfterBrake10s: afterBrake.speedKmh, gearAfterBrake: afterBrake.gear,
    }));
    await ctx.close();
  }
  console.log('errors', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
} finally { server.kill(); }
