import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, release } from 'node:os';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

const url = process.env.DR_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const out = process.env.DR_CAPTURE_DIR ?? 'tests/artifacts/baseline';
const preset = process.env.DR_PRESET ?? 'High';
const durationMs = 150_000;
const software = process.env.DR_SWIFTSHADER === '1';
const headed = process.env.DR_HEADED === '1';
const browser = await chromium.launch({
  headless: !headed,
  executablePath: process.env.DR_BROWSER_BIN,
  args: software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
const read = () => page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.getSnapshot());
const conditions = [];
let recordingStart;

const sample = async label => {
  const s = await read();
  const r = {
    label, elapsedMs: Math.round(performance.now() - recordingStart), preset: s.activePreset,
    weather: s.weather.id, camera: s.cameraMode, speedKmh: s.vehicle.speedKmh,
    mission: s.missionState.status, simulatedElapsedS: s.missionState.elapsedS,
    position: s.playerPose.worldPos, renderWindow: s.performance,
  };
  conditions.push(r);
  console.log(JSON.stringify({ label, elapsedMs: r.elapsedMs, speedKmh:r.speedKmh, camera:r.camera, fps:r.renderWindow.fps }));
  return r;
};
const untilElapsed = ms => wait(Math.max(0, recordingStart + ms - performance.now()));
const hold = async (key, ms) => {
  await page.keyboard.down(key);
  try { await wait(ms); } finally { await page.keyboard.up(key); }
};
await mkdir(out, { recursive:true });
try {
  await page.goto(url, { waitUntil:'domcontentloaded', timeout:60_000 });
  await page.waitForFunction(() => !!window.__DEADLY_ROADS_DEBUG__, undefined, { timeout:90_000 });
  await page.evaluate(preset => window.__DEADLY_ROADS_DEBUG__.setGraphicsPreset(preset), preset);
  await page.getByTestId('btn-mission-cargo').dispatchEvent('click');
  await page.getByTestId('gameplay-hud').waitFor({ timeout:60_000 });
  await page.evaluate(() => {
    const api = window.__DEADLY_ROADS_DEBUG__;
    api.setTimeOfDay(21);
    api.setWeather('rain');
  });
  await wait(software ? 5_000 : 30_000); // allow cold shaders and initial weather crossfade
  const renderer = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="game-canvas"]');
    let unmasked = null;
    try {
      const gl = canvas?.getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      if (ext) unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch { /* a WebGPU canvas has another context type */ }
    return { unmasked, userAgent:navigator.userAgent, dpr:devicePixelRatio, visible:document.visibilityState };
  });

  // Capture rAF scheduling independently from the game's rolling frame window.
  // Never use the debug physics stepper or teleport during the timed run.
  await page.evaluate((duration) => {
    const result = { values:[], hidden:false, finished:false, elapsedMs:0 };
    window.__drBaselineFrames = result;
    let start, prev;
    const frame = now => {
      start ??= now;
      if (document.visibilityState !== 'visible') result.hidden = true;
      if (prev !== undefined) result.values.push(now - prev);
      prev = now;
      result.elapsedMs = now - start;
      if (result.elapsedMs < duration) requestAnimationFrame(frame);
      else result.finished = true;
    };
    requestAnimationFrame(frame);
  }, durationMs);
  recordingStart = performance.now();
  await sample('rainy-night-chase-start');
  await hold('w', 5500);
  await sample('first-live-throttle');
  await hold('s', 4200);
  await page.getByTestId('hud-camera-btn').dispatchEvent('click');
  await untilElapsed(30_000);
  await sample('cab-and-mirrors');
  await hold('w', 4000);
  await hold('s', 4500);
  await untilElapsed(60_000);
  await sample('live-cab-drive');
  await page.getByTestId('hud-camera-btn').dispatchEvent('click');
  await untilElapsed(90_000);
  await sample('hood-and-wet-road');
  await page.getByTestId('hud-camera-btn').dispatchEvent('click');
  await untilElapsed(120_000);
  await sample('wide-camera');
  await untilElapsed(durationMs);
  await page.waitForFunction(() => window.__drBaselineFrames?.finished, undefined, { timeout:30_000 });
  await sample('end');

  const rows = await page.evaluate(() => window.__drBaselineFrames);
  const validFrames = rows.values.filter(x => Number.isFinite(x) && x > 0).sort((a,b) => a-b);
  if (!validFrames.length) throw Error('No foreground rAF samples recorded');
  const avg = validFrames.reduce((a,b)=>a+b,0) / validFrames.length;
  const round = n => Math.round(n*100)/100;
  const percentile = p => round(validFrames[Math.ceil(p * validFrames.length) - 1]);
  let git = null;
  try { git = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim(); } catch { /* exported bundle */ }
  const report = {
    comparisonClass: software ? 'software SwiftShader smoke; no physical GPU certification' :
      'requested normal GPU mode; confirm the engine and hardware renderer before using as a device baseline',
    git, durationMs:round(rows.elapsedMs), screen:{ width:1280,height:720 }, renderer,
    host:{ platform:platform(), arch:arch(), release:release(), cpu:cpus()[0]?.model, headed },
    kind:'Wall-time rAF schedule, not GPU time; per-phase game render telemetry included',
    pacing:{ count:validFrames.length, avgFps:round(1000/avg), p50Ms:percentile(.50), p95Ms:percentile(.95),
      p99Ms:percentile(.99), worstMs:round(validFrames.at(-1)), hitchesOver50ms:validFrames.filter(n=>n>50).length,
      budgetOverruns60With1msTolerance:validFrames.filter(n=>n>1000/60+1).length },
    hidden:rows.hidden, errors, conditions,
  };
  await writeFile(out+'/drive-baseline.json', JSON.stringify(report,null,2));
  console.log(JSON.stringify({result:report.pacing, errors, hidden:rows.hidden, durationMs:report.durationMs},null,2));
  const distance = Math.hypot(...['x','z'].map(axis =>
    conditions[1].position[axis] - conditions[0].position[axis]));
  if (errors.length || rows.hidden || distance < 1 || !conditions.some(p=>p.camera==='cab') ||
      conditions.some(p=>p.weather!=='rain') || conditions.some(p=>p.mission === 'failed')) {
    throw Error('Replay assertions failed; inspect drive-baseline.json for movement, visibility, scenario and runtime errors');
  }
} finally {
  await browser.close();
}
