// Low-cost CLI integration fixture, NOT the game, a performance profile or GPU evidence.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const dir = await mkdtemp(join(tmpdir(), 'drive-probe-fixture-'));
const html = `<canvas data-testid="game-canvas"></canvas><button data-testid="btn-mission-cargo">Cargo</button><div data-testid="gameplay-hud">Fixture HUD</div>
<script>
const canvas=document.querySelector('canvas'); canvas.getContext = () => null;
let preset, densityBuilt, throttle=0, t=0, x=0;
const held = new Set();
onkeydown = e => { if (e.isTrusted) held.add(e.code); };
onkeyup = e => { if (e.isTrusted) held.delete(e.code); };
const fixedFixture = () => { throttle=+held.has('KeyW'); t+=0.016; x+=throttle*0.04; requestAnimationFrame(fixedFixture); };
const req = indexedDB.open('deadly-roads-db',1);
req.onsuccess = () => {
  const store = req.result.transaction('saves').objectStore('saves'), row=store.get('primary-save');
  row.onsuccess = () => {
    preset=row.result?.selectedPreset;
    if (!preset) throw Error('No durable preset restored before fixture boot');
    const density = () => preset==='Low' ? .25 : .85;
    densityBuilt=density(); req.result.close();
    window.__DEADLY_ROADS_DEBUG__={
      getSnapshot:() => ({activePreset:preset, weather:{id:'rain'}, cameraMode:'chase', performance:{},
        missionState:{status:'active',missionId:'fixture',elapsedS:t},
        playerPose:{worldPos:{x,y:0,z:0},segmentId:'fixture',sNorm:0},
        vehicle:{speedKmh:0,throttle,brake:0,gear:1,handbrake:location.search==='?blocked',immobilized:false,doorsOpen:false}}),
      getReplayProbe:terrain => ({wheelGrounded:[true], terrain:terrain ? {profilePreset:preset,profileDensity:density(),
        configuredDensity:density(),nearChunksByBuildDensity:{[densityBuilt]:2},thinInstanceSources:1,residentThinInstances:8}:null}),
      setGraphicsPreset:p=>{preset=p}, setTimeOfDay:()=>{}, setWeather:()=>{},
    };
    requestAnimationFrame(fixedFixture);
  };
};
</script>`;
const server = createServer((_,res) => { res.writeHead(200,{'content-type':'text/html'}); res.end(html); });
try {
  await new Promise(done => server.listen(0,'127.0.0.1',done));
  const base='http://127.0.0.1:'+server.address().port+'/';
  for (const [path,blocked] of [['cold',false],['high-to-low',true]]) {
    const env={...process.env, DR_SWIFTSHADER:'1', DR_HEADED:'0', DR_PREFLIGHT_ONLY:'1', DR_PRESET:'Low',
      DR_PRESET_PATH:path, DR_CAPTURE_DIR:dir, DR_PREVIEW_URL:base+(blocked?'?blocked':'')};
    let failure;
    try { await exec(process.execPath,['scripts/drive-baseline.mjs'],{env, timeout:45_000}); } catch (e) { failure=e; }
    const r=JSON.parse(await readFile(join(dir,'drive-baseline.json'),'utf8'));
    assert.equal(r.status,blocked?'blocked':'preflight-passed-only',r.reason ?? failure?.stderr);
    assert.equal(Boolean(failure),blocked);
    assert.equal(r.beforeSwitch.preset,blocked?'High':'Low'); assert.equal(r.afterSwitch.preset,'Low');
    assert.deepEqual(r.afterSwitch.terrain.nearChunksByBuildDensity,blocked?{'0.85':2}:{'0.25':2});
    assert.equal(r.pacing,undefined);
    if (blocked) assert.match(r.preflight.reason,/handbrake/);
    else { assert.ok(r.preflight.poweredSimS>=1 && r.preflight.horizontalM>=1); assert.ok(r.preflight.keyUpAcknowledged); }
    console.log('PASS: browser fixture '+path+' -> '+r.status+' (no game/FPS measurement)');
  }
} finally { server.close(); await rm(dir,{recursive:true,force:true}); }
