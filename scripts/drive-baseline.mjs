import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, release } from 'node:os';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { checkPresetEvidence, horizontalDistance, presetStorageState, verifyMotion } from './drive-probe.mjs';

const url = process.env.DR_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const out = process.env.DR_CAPTURE_DIR ?? 'tests/artifacts/baseline';
const preset = process.env.DR_PRESET ?? 'High';
const presetPath = process.env.DR_PRESET_PATH ?? 'cold';
if (!['cold', 'high-to-low'].includes(presetPath) || (presetPath === 'high-to-low' && preset !== 'Low'))
  throw Error('DR_PRESET_PATH must be cold, or high-to-low with DR_PRESET=Low');
const bootPreset = presetPath === 'cold' ? preset : 'High';
const storageState = presetStorageState(url, bootPreset);
const durationMs = 150_000;
const software = process.env.DR_SWIFTSHADER === '1';
const headed = process.env.DR_HEADED === '1';
const preflightOnly = process.env.DR_PREFLIGHT_ONLY === '1';
let browser, page;
const errors = [];
const conditions = [];
let recordingStart;

const read = (includeTerrain = false) => page.evaluate(includeTerrain => {
  const api = window.__DEADLY_ROADS_DEBUG__, s = api.getSnapshot(), v = s.vehicle;
  const probe = api.getReplayProbe(includeTerrain);
  const canvas = document.querySelector('[data-testid="game-canvas"]');
  return {
    preset: s.activePreset, weather: s.weather.id, camera: s.cameraMode, speedKmh: v.speedKmh,
    mission: s.missionState.status, missionId: s.missionState.missionId, simulatedElapsedS: s.missionState.elapsedS,
    position: s.playerPose.worldPos, segmentId: s.playerPose.segmentId, sNorm: s.playerPose.sNorm,
    throttle: v.throttle, brake: v.brake, gear: v.gear, handbrake: v.handbrake, doorsOpen: v.doorsOpen,
    immobilized: v.immobilized, wheelGrounded: probe.wheelGrounded, ...window.__drKeys,
    focused: document.hasFocus(), visibility: document.visibilityState, focusElement: document.activeElement?.tagName,
    // Canvas backing-store pixels can differ from the CSS viewport as dynamic resolution adapts.
    canvasPixels: { width: canvas.width, height: canvas.height },
    renderWindow: s.performance, ...(includeTerrain ? { terrain: probe.terrain } : {}),
  };
}, includeTerrain);
const sample = async label => {
  const s = await read();
  const r = { label, elapsedMs: Math.round(performance.now() - recordingStart), ...s };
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
let git = null;
try { git = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim(); } catch { /* exported bundle */ }
const report = {
  git, status: 'setup', presetPath, preflightOnly, requestedPreset: preset, bootPreset, beforeSwitch: null, afterSwitch: null,
  comparisonClass: software ? 'software SwiftShader smoke; no physical GPU certification' :
    'requested normal GPU mode; confirm the engine and hardware renderer before using as a device baseline',
  host: { platform:platform(), arch:arch(), release:release(), cpu:cpus()[0]?.model, headed },
  viewportCss: { width:1280, height:720 }, renderer: null, errors, preflight: null, conditions,
};
const save = () => writeFile(out + '/drive-baseline.json', JSON.stringify(report, null, 2));
const launchCargoInRain = async () => {
  await page.getByTestId('btn-mission-cargo').dispatchEvent('click');
  await page.getByTestId('gameplay-hud').waitFor({ timeout:60_000 });
  await page.evaluate(() => {
    const api = window.__DEADLY_ROADS_DEBUG__;
    api.setTimeOfDay(21); api.setWeather('rain');
  });
};
async function run() {
  browser = await chromium.launch({
    headless: !headed,
    executablePath: process.env.DR_BROWSER_BIN,
    args: software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
  });
  page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, storageState });
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(() => {
    const trace = window.__drKeys = { trustedWDown: 0, trustedWUp: 0, focusLosses: 0 };
    for (const [event, field] of [['keydown', 'trustedWDown'], ['keyup', 'trustedWUp']])
      window.addEventListener(event, e => { if (e.code === 'KeyW' && e.isTrusted && !e.repeat) trace[field]++; }, true);
    window.addEventListener('blur', () => { trace.focusLosses++; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) trace.focusLosses++; });
  });
  await page.bringToFront();
  await page.goto(url, { waitUntil:'domcontentloaded', timeout:60_000 });
  await page.waitForFunction(() => !!window.__DEADLY_ROADS_DEBUG__, undefined, { timeout:90_000 });
  report.beforeSwitch = await read(true);
  checkPresetEvidence(report.beforeSwitch, bootPreset, true);
  if (presetPath === 'high-to-low')
    await page.evaluate(p => window.__DEADLY_ROADS_DEBUG__.setGraphicsPreset(p), preset);
  report.afterSwitch = await read(true);
  checkPresetEvidence(report.afterSwitch, preset, presetPath === 'cold');
  await launchCargoInRain();
  await wait(software ? 5_000 : 30_000); // allow cold shaders and initial weather crossfade
  report.renderer = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="game-canvas"]');
    let unmasked = null;
    try {
      const gl = canvas?.getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      if (ext) unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch { /* a WebGPU canvas has another context type */ }
    return { unmasked, userAgent:navigator.userAgent, dpr:devicePixelRatio, visible:document.visibilityState };
  });
  if (/swiftshader|llvmpipe|software rasterizer/i.test(report.renderer.unmasked ?? ''))
    report.comparisonClass = 'reported software rasterizer; no physical GPU certification';

  report.status = 'preflight';
  report.preflight = await verifyMotion({ read, keyDown: () => page.keyboard.down('w'),
    keyUp: () => page.keyboard.up('w') });
  await save();
  if (report.preflight.status !== 'passed') throw Error('Keyboard motion preflight blocked: ' + report.preflight.reason);
  if (errors.length) throw Error('Runtime error during setup/preflight');
  if (preflightOnly) {
    report.status = 'preflight-passed-only';
    await save();
    console.log('Motion preflight passed; no timed profile requested.');
    return;
  }
  // Restart via the actual menu, not a teleport or synthetic simulation step.
  // Do not let a variable-length readiness check donate distance/speed to the timed assertion.
  await page.getByTestId('hud-menu-btn').dispatchEvent('click');
  await launchCargoInRain();
  report.status = 'recording';
  await save(); // A subsequently interrupted run must not look like an old passing trial.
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
  await page.keyboard.down('w');
  try { await wait(5500); await sample('first-live-throttle'); } finally { await page.keyboard.up('w'); }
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
  Object.assign(report, {
    durationMs:round(rows.elapsedMs), frameIntervalsMs:rows.values,
    kind:'Wall-time rAF schedule, not GPU time; per-phase game render telemetry included',
    pacing:{ count:validFrames.length, avgFps:round(1000/avg), p50Ms:percentile(.50), p95Ms:percentile(.95),
      p99Ms:percentile(.99), worstMs:round(validFrames.at(-1)), hitchesOver50ms:validFrames.filter(n=>n>50).length,
      budgetOverruns60With1msTolerance:validFrames.filter(n=>n>1000/60+1).length },
    hidden:rows.hidden, terrainAtEnd: (await read(true)).terrain,
  });
  const first = conditions[0], powered = conditions[1];
  report.timedFirstDriveM = horizontalDistance(first.position, powered.position);
  if (errors.length || rows.hidden || !Number.isFinite(report.timedFirstDriveM) || report.timedFirstDriveM < 1 ||
      powered.throttle !== 1 || powered.gear < 1 || powered.trustedWDown <= first.trustedWDown ||
      conditions.some(p=>!p.focused || p.focusLosses !== first.focusLosses || p.mission !== 'active' || p.weather !== 'rain' || p.preset !== preset) ||
      !['chase','cab','hood','orbit'].every(mode => conditions.some(p=>p.camera === mode)))
    throw Error('Timed replay failed motion/input, foreground, scenario, camera or runtime checks');
  report.status = 'passed';
  await save();
  console.log(JSON.stringify({status:report.status, result:report.pacing, durationMs:report.durationMs},null,2));
}
try {
  await run();
} catch (error) {
  report.blockedDuring = report.status;
  report.status = 'blocked';
  report.reason = String(error.message ?? error);
  await save();
  throw error;
} finally {
  await browser?.close();
}
