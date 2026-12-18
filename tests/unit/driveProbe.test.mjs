import { describe, it, expect, vi } from 'vitest';
import { indexedDB as fakeDB } from 'fake-indexeddb';
import { SaveManager, PRIMARY_SAVE_KEY } from '../../src/storage/SaveManager.ts';
import { DEFAULT_DB_NAME, DEFAULT_DB_VERSION, DEFAULT_STORE_NAME, IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { ChunkStreamer } from '../../src/world/ChunkStreamer.ts';
import { checkPresetEvidence, presetStorageState, verifyMotion } from '../../scripts/drive-probe.mjs';

describe('drive baseline evidence (fixtures, never GPU results)', () => {
  it('seeds the real save store/sparse V1 migrator without mutating a user profile', async () => {
    vi.stubGlobal('indexedDB', fakeDB);
    const store = new IndexedDbStore();
    const manager = new SaveManager(store);
    try {
      const { origins: [origin] } = presetStorageState('http://127.0.0.1:4173/play', 'Low');
      const [db] = origin.indexedDB, [table] = db.stores, [row] = table.records;
      expect(origin.origin).toBe('http://127.0.0.1:4173');
      expect([db.name, db.version, table.name, row.key]).toEqual([DEFAULT_DB_NAME, DEFAULT_DB_VERSION, DEFAULT_STORE_NAME, PRIMARY_SAVE_KEY]);
      await store.put(row.key, row.value);
      const save = await manager.load();
      expect(save).toMatchObject({ schemaVersion: 1, selectedPreset: 'Low', mobileFpsMode: 60, selectedVehicleId: 'garuda-k650' });
      expect(save.playerPose.worldPos).toBeDefined();
      expect(() => presetStorageState(origin.origin, 'Typo')).toThrow();
    } finally { await store.delete(PRIMARY_SAVE_KEY); await manager.dispose(); vi.unstubAllGlobals(); }
  });

  it('distinguishes actual resident density and thin instances from a changed profile', () => {
    const buildChunk = (gx, gz, lodLevel, density) => ({
      spec:{ chunkId:'chunk_x'+gx+'_z'+gz, gridX:gx, gridZ:gz, lodLevel }, buildVegetationDensity:density,
      worldCenter:{ x:(gx+.5)*256, y:0, z:(gz+.5)*256 }, childMeshes:[{thinInstanceCount:3},{thinInstanceCount:0}],
      vertexCount:1, dispose:() => {},
    });
    const streamer = new ChunkStreamer({ buildChunk }, { vegetationDensity:.85, activePhysicsRadiusM:10, midLodRadiusM:10, vistaRadiusM:10 });
    streamer.preloadAround({x:128,y:0,z:128});
    const state = (preset, density) => ({ preset, terrain:{ profilePreset:preset, profileDensity:density, ...streamer.getTerrainBuildEvidence() } });
    expect(() => checkPresetEvidence(state('High',.85), 'High', true)).not.toThrow();
    streamer.setVegetationDensity(.25, false);
    const low = state('Low',.25);
    expect(low.terrain).toMatchObject({ configuredDensity:.25, nearChunksByBuildDensity:{'0.85':1},
      thinInstanceSources:1, residentThinInstances:3 });
    expect(() => checkPresetEvidence(low, 'Low', true)).toThrow();
    expect(() => checkPresetEvidence(low, 'Low', false)).not.toThrow();
    expect(() => checkPresetEvidence({...low, preset:'High'}, 'Low', false)).toThrow();
    streamer.dispose();
  });

  function setup(sample = () => ({})) {
    let ms = 0, held = false, down = 0, up = 0;
    const read = () => ({
      focused:true, visibility:'visible', mission:'active', throttle:held ? 1 : 0, brake:0, gear:1,
      simulatedElapsedS:ms / 1000, position:{ x:ms / 400, z:0 }, trustedWDown:down, trustedWUp:up, focusLosses:0,
      ...sample(ms, held),
    });
    const io = { read, keyDown:() => { held = true; down++; }, keyUp:() => { held = false; up++; },
      now:() => ms, sleep:n => { ms += n; } };
    return { io, state:() => ({ms, held, down, up}) };
  }
  const run = async (f, limit = 2_000) => verifyMotion(f.io, {wallMs:limit, pollMs:250});

  it('requires a full powered simulation second after the first real sample, not just keydown', async () => {
    const f = setup((ms,held) => ({throttle:held && ms >= 500 ? 1 : 0}));
    const r = await run(f);
    expect(r).toMatchObject({status:'passed', poweredSimS:1, horizontalM:2.5, keyUpAcknowledged:true, firstPowered:{simulatedElapsedS:.5}});
    expect(f.state()).toEqual({ms:1500, held:false, down:1, up:1});
  });
  it.each([
    ['unobserved input with passive drift', () => ({throttle:0}), 'no confirmed forward throttle'],
    ['non-forward gear', () => ({gear:-1}), 'no confirmed forward throttle'],
    ['untrusted W', () => ({trustedWDown:0}), 'no confirmed forward throttle'],
    ['sparse ticks despite displacement', ms => ({simulatedElapsedS:ms/100000}), 'insufficient powered simulation'],
    ['wall time and ticks but no horizontal travel', () => ({position:{x:0,z:0}}), 'insufficient powered simulation'],
    ['interrupt then regain focus between polls', ms => ({focusLosses:ms >= 250 ? 1 : 0}), 'interrupted'],
  ])('blocks %s and releases W', async (_, modify, reason) => {
    const f = setup(modify), r = await run(f);
    expect(r.status).toBe('blocked');
    expect(r.reason).toContain(reason);
    expect(f.state()).toMatchObject({held:false, up:1});
  });
  it('never sends input to an already hidden tab', async () => {
    const f = setup(() => ({visibility:'hidden'}));
    expect((await run(f)).reason).toContain('not focused and visible');
    expect(f.state()).toMatchObject({down:0,up:0});
  });
  it('will not pass on a missing trusted keyup', async () => {
    const f = setup(() => ({trustedWUp:0})), r = await run(f);
    expect(r.status).toBe('blocked');
    expect(r.reason).toContain('no trusted keyup');
  });
  it('bounds a stalled browser read and still sends keyup', async () => {
    const f = setup(), read = f.io.read;
    f.io.read = () => f.state().held ? new Promise(() => {}) : read();
    const r = await run(f,20);
    expect(r.status).toBe('blocked');
    expect(r.reason).toContain('deadline');
    expect(f.state()).toMatchObject({held:false, up:1});
  });
});
