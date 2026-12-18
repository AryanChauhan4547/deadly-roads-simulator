import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try {
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:4173/'); if (r.ok) break; } catch {} await wait(500); }
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
  await wait(6000);
  await page.screenshot({ timeout: 180000, path: 'docs/graphics-overhaul/screenshots/m7-after-menu.png' });
  const menuText = await page.evaluate(() => document.body.innerText.includes('seg-main'));
  await page.evaluate(() => document.querySelector('[data-testid="btn-free-roam"]').click());
  await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 180000, state: 'attached' });
  await page.keyboard.down('w');
  await wait(15000);
  const fps1 = await page.textContent('[data-testid="hud-fps-badge"]');
  await page.screenshot({ timeout: 180000, path: 'docs/graphics-overhaul/screenshots/m7-after-driving.png' });
  await wait(6000);
  const fps2 = await page.textContent('[data-testid="hud-fps-badge"]');
  await page.keyboard.up('w');
  await page.screenshot({ timeout: 180000, path: 'docs/graphics-overhaul/screenshots/m7-after-driving2.png' });
  const snap = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.().performance ?? null);
  console.log(JSON.stringify({ menuHasSegMain: menuText, fps1, fps2, perf: snap, errors: errors.slice(0, 10) }, null, 2));
  await browser.close();
} finally { server.kill(); }
