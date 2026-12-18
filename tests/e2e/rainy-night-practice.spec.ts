import { expect, test } from '@playwright/test';
import { createDefaultSaveGame } from '../../src/schemas/save.ts';
import { createIdleMissionRuntimeState } from '../../src/schemas/mission.ts';

test.use({ serviceWorkers: 'block' });

test('rainy cab practice is playable and leaves the saved mission and weather alone', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // Seed a genuine career record before boot, rather than compiling High
  // and switching shaders mid-run on a CPU renderer. The game still loads
  // and checkpoints its real IndexedDB journal; no gameplay system is mocked.
  await page.route('**/', route => route.fulfill({ contentType: 'text/html', body: '<title>Career fixture</title>' }), { times: 1 });
  await page.goto('/');
  const seed = createDefaultSaveGame();
  seed.selectedVehicleId = 'himachal-sherpa-420';
  seed.selectedPreset = 'Low';
  seed.mobileFpsMode = 30;
  seed.weather = 'fog';
  seed.activeMissionSnapshot = {
    ...createIdleMissionRuntimeState(), missionId: 'mission-zoji-ridge-express',
    type: 'passenger', status: 'active', riders: [], elapsedS: 23.75,
  };
  await page.evaluate(async career => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('deadly-roads-db', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('saves');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(career, 'primary-save');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }, seed);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const practice = page.getByTestId('btn-rainy-night');
  if (testInfo.project.name.includes('mobile')) await practice.tap();
  else { await practice.focus(); await page.keyboard.press('Enter'); }
  await expect(page.getByTestId('hud-menu-btn')).toContainText('End practice');
  await expect(page.getByTestId('hud-mission-title')).toHaveText('Himalayan Free Roam');
  const snap = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot());
  expect(snap.vehicle.vehicleId).toBe('himachal-sherpa-420');
  expect(snap.vehicle.headlights).toBe(true);
  expect(snap.weather.id).toBe('rain');
  expect(snap.weather.timeOfDayHours).toBeGreaterThanOrEqual(21.5);
  expect(snap.weather.timeOfDayHours).toBeLessThan(22);
  expect(snap.cameraMode).toBe('cab');
  expect(snap.activePreset).toBe('Low');
  if (!testInfo.project.name.includes('mobile')) {
    // Hold an actual control; only advance simulation time deterministically.
    await page.keyboard.down('w');
    try {
      const driven = await page.evaluate(() => {
        const game = window.__DEADLY_ROADS_DEBUG__!;
        game.advanceSimulationForTest(2.5);
        return game.getSnapshot().vehicle;
      });
      expect(driven.throttle).toBeGreaterThan(0);
      expect(driven.speedKmh).toBeGreaterThan(1);
    } finally { await page.keyboard.up('w'); }
  }
  await testInfo.attach('practice-state', {
    body: JSON.stringify({ camera: snap.cameraMode, lamps: snap.vehicle.headlights, weather: snap.weather }),
    contentType: 'application/json',
  });
  if (testInfo.project.name.includes('mobile')) await page.getByTestId('hud-camera-btn').tap();
  else {
    await page.keyboard.press('c');
    // InputManager consumes a queued key on the next real fixed simulation tick.
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.advanceSimulationForTest(1 / 30));
  }
  await expect.poll(() => page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().cameraMode)).toBe('hood');
  await page.getByTestId('hud-settings-btn').click();
  await expect(page.getByTestId('settings-save-now')).toHaveCount(0);
  await page.getByTestId('settings-weather-storm').click();
  await page.getByTestId('settings-close-btn').click();
  await expect.poll(() => page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().weather.id)).toBe('storm');

  if (testInfo.project.name.includes('mobile')) {
    // A reload always discards temporary practice.
    await page.reload({ waitUntil: 'domcontentloaded' });
  } else {
    await page.keyboard.press('Escape');
  }
  await page.getByTestId('btn-continue').click();
  await expect(page.getByTestId('hud-mission-title')).toContainText('Zoji Ridge Express');
  await expect.poll(() => page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot().weather.id)).toBe('fog');
  expect(errors).toEqual([]);
});
