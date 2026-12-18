// Deliberately separate from the screenshot suite: waits for a trusted
// input, then reads real scene audio through a transparent AnalyzerNode tap.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(root, process.env.AUDIO_SMOKE_DIST || 'dist');
const output = path.resolve(root, process.env.AUDIO_SMOKE_RESULT || 'test-results/audio-smoke.json');
const vehicle = process.env.AUDIO_SMOKE_VEHICLE || 'truck';
const voice = process.env.AUDIO_SMOKE_VOICE || 'texture';
if (!['truck', 'bus'].includes(vehicle) || !['texture', 'periodic'].includes(voice)) {
  throw new Error('AUDIO_SMOKE_VEHICLE must be truck/bus and AUDIO_SMOKE_VOICE must be texture/periodic.');
}
const entry = (await readFile(path.join(dist, 'index.html'), 'utf8')).match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
if (!entry) throw new Error('Build the exact branch with npm run build before this smoke.');
const entrySha256 = createHash('sha256').update(await readFile(path.join(dist, entry))).digest('hex');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1/');
    const file = path.resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(dist + '/')) throw Error('path');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
    localStorage.setItem('deadly-roads-fallback:primary-save', JSON.stringify({ schemaVersion: 1, selectedPreset: 'Low', mobileFpsMode: 30 }));
    const nativeRAF = window.requestAnimationFrame.bind(window);
    let parked = false;
    window.requestAnimationFrame = fn => nativeRAF(t => { if (!parked) fn(t); });
    window.__parkVisual = () => new Promise(ok => nativeRAF(() => { parked = true; nativeRAF(() => nativeRAF(() => ok())); }));
    const nativeConnect = AudioNode.prototype.connect;
    const gains = new WeakMap(), lowpasses = new WeakMap();
    const route = { taps: [], gestures: [], periodicWaves: 0, firingBuffers: 0 };
    document.addEventListener('pointerdown', e => route.gestures.push({ type: e.type, trusted: e.isTrusted }), true);
    document.addEventListener('keydown', e => route.gestures.push({ type: e.type, key: e.key, trusted: e.isTrusted }), true);
    const oldGain = BaseAudioContext.prototype.createGain;
    BaseAudioContext.prototype.createGain = function () {
      const node = oldGain.call(this);
      const nodes = gains.get(this) || [];
      nodes.push(node); gains.set(this, nodes); return node;
    };
    const oldBiquad = BaseAudioContext.prototype.createBiquadFilter;
    BaseAudioContext.prototype.createBiquadFilter = function () {
      const node = oldBiquad.call(this);
      const nodes = lowpasses.get(this) || [];
      nodes.push(node); lowpasses.set(this, nodes); return node;
    };
    const oldBuffer = BaseAudioContext.prototype.createBuffer;
    BaseAudioContext.prototype.createBuffer = function (channels, length, rate) {
      if (channels === 1 && length === 87600 && rate === 12_000) route.firingBuffers++;
      return oldBuffer.call(this, channels, length, rate);
    };
    const oldWave = BaseAudioContext.prototype.createPeriodicWave;
    BaseAudioContext.prototype.createPeriodicWave = function (...args) {
      route.periodicWaves++; return oldWave.apply(this, args);
    };
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination && this instanceof GainNode) {
        const a = this.context.createAnalyser(); a.fftSize = 2048;
        nativeConnect.call(this, a, ...args);
        nativeConnect.call(a, dest);
        route.taps.push({ ctx: this.context, a, master: this, createdOnGesture: route.gestures.at(-1) || null });
        return dest;
      }
      return nativeConnect.call(this, dest, ...args);
    };
    window.__mixDiagnostic = () => {
      const t = route.taps[0];
      if (!t) return { taps: 0, gestures: route.gestures };
      const buf = new Float32Array(t.a.fftSize);
      t.a.getFloatTimeDomainData(buf);
      let peak = 0, power = 0;
      for (const v of buf) { peak = Math.max(peak, Math.abs(v)); power += v * v; }
      return {
        taps: route.taps.length, gestures: [...route.gestures], createdOnGesture: t.createdOnGesture,
        periodicWaves: route.periodicWaves, firingBuffers: route.firingBuffers,
        state: t.ctx.state, sampleRate: t.ctx.sampleRate, time: t.ctx.currentTime,
        rms: Math.sqrt(power / buf.length), peak, masterGain: t.master.gain.value,
        engineGain: gains.get(t.ctx)[3]?.gain.value, engineCutoffHz: lowpasses.get(t.ctx)[0]?.frequency.value,
      };
    };
  });
  const read = () => page.evaluate(() => {
    const s = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
    return { mix: window.__mixDiagnostic(), game: {
      pose: s.playerPose.worldPos, segment: s.playerPose.segmentId, rpm: s.vehicle.rpm,
      gear: s.vehicle.gear, speed: s.vehicle.speedKmh, poseProgress: s.playerPose.sNorm,
      throttle: s.vehicle.throttle, camera: s.cameraMode, vehicleId: s.vehicle.vehicleId,
      powertrain: s.vehicle.powertrain ?? null,
    } };
  });
  const step = seconds => page.evaluate(seconds => window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(seconds), seconds);
  const wait = () => page.waitForTimeout(260);
  await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__DEADLY_ROADS_DEBUG__);
  const before = await read();
  assert.equal(before.mix.taps, 0);
  console.log('pre-gesture: no destination graph');
  await page.getByTestId(vehicle === 'bus' ? 'btn-mission-passenger' : 'btn-mission-cargo').click();
  await page.waitForFunction(() => window.__mixDiagnostic().state === 'running');
  await page.getByTestId('gameplay-hud').waitFor();
  await page.evaluate(() => window.__parkVisual());
  await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-01', 0.012, 0));
  await step(.24);
  await wait();
  const idle = await read();
  assert.equal(idle.mix.createdOnGesture?.trusted, true);
  if (voice === 'texture') {
    assert.equal(idle.mix.firingBuffers, 1);
    assert.equal(idle.mix.periodicWaves, 0);
  } else {
    assert.ok(idle.mix.periodicWaves > 0);
  }
  assert.ok(idle.mix.rms > 0.002);
  console.log('trusted by user input; initial exterior audio', idle.mix.rms, idle.game.rpm, idle.mix.engineCutoffHz);

  await page.keyboard.down('w');
  await step(2.4);
  await wait();
  await step(.06);
  await wait();
  const moving = await read();
  const displacement = Math.hypot(moving.game.pose.x - idle.game.pose.x, moving.game.pose.z - idle.game.pose.z);
  assert.ok(displacement > 0.5, 'no physical progress ' + JSON.stringify({ idle: idle.game, moving: moving.game }));
  assert.ok(Math.abs(moving.game.speed) > 1.2);
  assert.ok(moving.mix.rms > 0.002);
  if (voice === 'texture') {
    assert.ok(moving.game.powertrain?.combustionTorqueNm > 0);
    assert.ok(moving.game.powertrain?.tractiveEngineTorqueNm > 0);
  }
  assert.ok(moving.mix.engineCutoffHz > idle.mix.engineCutoffHz * 1.25);
  console.log('moving', displacement, moving.game.speed, moving.mix.rms, moving.mix.engineCutoffHz);

  // Switch through the actual cab HUD control. Animation RAF stays parked to
  // isolate audio; real controls/simulation still drive the heard sound.
  const camera = await page.getByTestId('hud-camera-btn').boundingBox();
  assert.ok(camera);
  await page.mouse.click(camera.x + camera.width / 2, camera.y + camera.height / 2);
  await step(.08);
  await wait();
  await step(.035);
  await wait();
  const cab = await read();
  assert.equal(cab.game.camera, 'cab');
  assert.ok(cab.mix.rms > 0.002);
  assert.ok(cab.mix.engineCutoffHz < moving.mix.engineCutoffHz * 0.90);
  await page.keyboard.up('w');
  console.log('cab lower cutoff', cab.mix.engineCutoffHz, 'rms', cab.mix.rms);

  const audioButton = await page.getByRole('button', { name: 'Audio', exact: true }).boundingBox();
  assert.ok(audioButton);
  await page.mouse.click(audioButton.x + audioButton.width / 2, audioButton.y + audioButton.height / 2);
  await page.waitForTimeout(550);
  const muted = await read();
  assert.ok(muted.mix.masterGain < 0.001);
  assert.ok(muted.mix.rms < 0.0001);
  assert.deepEqual(errors, []);
  const result = {
    entry, entrySha256, statedGitSha: process.env.AUDIO_BUILD_SHA || null, vehicle, voice,
    browser: 'headless Chromium Web Audio; no listening or hardware performance verdict',
    before, idle, moving, cab, muted, displacement, errors,
  };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({
    idleRms: idle.mix.rms, movingRms: moving.mix.rms, cabRms: cab.mix.rms, mutedRms: muted.mix.rms,
    displacement, movingSpeed: moving.game.speed, exteriorCutoff: moving.mix.engineCutoffHz,
    cabCutoff: cab.mix.engineCutoffHz, errors,
  }));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
