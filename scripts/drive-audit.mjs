import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser = await chromium.launch({headless: false});
const dir = 'tests/artifacts/keyboard';
await mkdir(dir,{recursive:true});
try {
  for (const mission of ['cargo','passenger']) {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    const snapshot = () => page.evaluate(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot());
    const waitFor = fn => page.waitForFunction(fn, undefined, {timeout:20000});
    const shot = name => page.screenshot({path:dir+'/'+mission+'-'+name+'.jpg',quality:90});
    await page.goto('http://127.0.0.1:4173/');
    await page.getByTestId('btn-mission-'+mission).click();
    const initial = await snapshot();
    if (mission === 'passenger') {
      await page.keyboard.press('g');
      await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().missionState.aboardPassengers >= 8);
      for(let i=0;i<5;i++) await page.keyboard.press('c');
      await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().cameraMode === 'passenger');
      await shot('cabin');
      await page.keyboard.press('c');
      await page.keyboard.press('g');
    }
    await page.keyboard.down('w');
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.speedKmh > 14);
    await shot('road');
    await page.keyboard.down('d');
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.steerAngleRad > 0.07);
    await page.keyboard.up('d');
    await page.keyboard.up('w');
    const drive = await snapshot();
    assert(drive.playerPose.worldPos.z > initial.playerPose.worldPos.z + 1);
    await page.keyboard.down('s');
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.speedKmh < 0.5);
    assert.notEqual((await snapshot()).vehicle.gear, -1, 'Service brake should not select reverse');
    await page.keyboard.up('s');
    // Wait for an actual sampled release, rather than a wall-clock sleep
    // that can expire between frames on a software renderer.
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.brake === 0);
    await page.keyboard.down('s');
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.gear === -1);
    const stop = await snapshot();
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().vehicle.speedKmh > 5);
    const reverse = await snapshot();
    assert(reverse.playerPose.worldPos.z < stop.playerPose.worldPos.z);
    await page.keyboard.up('s');
    for(let i=0;i<4;i++) await page.keyboard.press('c');
    await waitFor(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot().cameraMode === 'wheel');
    await shot('wheel');
    console.log(mission, {speedKmh:drive.vehicle.speedKmh, reverseM:stop.playerPose.worldPos.z-reverse.playerPose.worldPos.z});
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
