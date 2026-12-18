// @vitest-environment node
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import { WeatherAndDisasterSystem, WEATHER_CATALOG } from '../../src/world/WeatherAndDisasterSystem.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';

it('lifts a saved road obstruction with a live Havok body before reopening', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const dt = 1/120;
  const plugin = new HavokPlugin(true, await HavokPhysics({wasmBinary:Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer}));
  scene.enablePhysics(new Vector3(0,-9.81,0),plugin);
  plugin.setTimeStep(dt);
  const graph = createHimalayanRoadGraphSampler();
  const zone = WEATHER_CATALOG.rockfallZones[1];
  const p = graph.sampleSegment(zone.segmentId,zone.sNorm).worldPos;
  const origin = new FloatingOriginManager({initialOriginOffset:p});
  const field = new MountainHeightField(graph);
  const materials = {terrainMaterial:new StandardMaterial('ground',scene)} as unknown as ProceduralPBRMaterials;
  const terrain = new TerrainChunkBuilder(scene,field,materials,origin);
  const chunk = terrain.buildChunk(Math.floor(p.x/256),Math.floor(p.z/256),0,0);
  const system = new WeatherAndDisasterSystem({scene,roadGraph:graph,originManager:origin,heightField:field});
  system.loadRockfallStates([{id:zone.id,segmentId:zone.segmentId,status:'blocking',
    boulderPositions:[{...p,y:p.y+1}],elapsedSinceBlockingS:0}]);
  let height = 0, cleared = false;
  for (let i=0;i<600/dt;i++) {
    scene.getPhysicsEngine()!._step(dt);
    system.update(dt,p,Vector3.Zero(),false);
    const rf = system.getRockfallStates()[1];
    if (rf.status === 'cleared') { cleared=true; break; }
    height = Math.max(height,rf.boulderPositions[0].y-p.y);
  }
  expect(height).toBeGreaterThan(4.8);
  expect(cleared).toBe(true);
  system.dispose();
  chunk.dispose();
  scene.dispose();
  engine.dispose();
});

it('a real trunk tumbles onto the Lower Gorge carriageway, is lifted by a crew and is gone only after inspection', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const dt = 1/60;
  const plugin = new HavokPlugin(true, await HavokPhysics({
    wasmBinary:Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer,
  }));
  scene.enablePhysics(new Vector3(0,-9.81,0), plugin);
  plugin.setTimeStep(dt);
  const graph = createHimalayanRoadGraphSampler();
  const zone = WEATHER_CATALOG.rockfallZones.find(z => z.timber)!;
  const road = graph.sampleSegment(zone.segmentId, zone.sNorm);
  const p = road.worldPos;
  const origin = new FloatingOriginManager({initialOriginOffset:p});
  const field = new MountainHeightField(graph);
  const materials = {terrainMaterial:new StandardMaterial('ground', scene)} as unknown as ProceduralPBRMaterials;
  const terrain = new TerrainChunkBuilder(scene, field, materials, origin);
  const chunk = terrain.buildChunk(Math.floor(p.x/256), Math.floor(p.z/256), 0, 0);
  const system = new WeatherAndDisasterSystem({ scene, roadGraph:graph, originManager:origin, heightField:field });
  const state = () => system.getRockfallStates().find(s => s.id === zone.id)!;
  try {
    const standing = scene.getMeshByName('standing-snag-' + zone.id);
    expect(standing).not.toBeNull();
    expect(state().boulderPositions).toHaveLength(0);
    const idleBody = standing!.physicsBody;
    const idleCenter = standing!.position.clone();
    system.triggerRockfall(zone.id);
    const start = state();
    const getTrunk = () => scene.getMeshByName('windthrown-pine-' + zone.id);
    expect(getTrunk()).toBe(standing);
    expect(getTrunk()!.physicsBody).toBe(idleBody);
    expect(Vector3.Distance(getTrunk()!.position, idleCenter)).toBe(0);
    expect(getTrunk()!.physicsBody?.getMassProperties().mass).toBeCloseTo(zone.timber!.massKg, 1);
    const phases = new Set<string>();
    let onRoad = false, lifted = false, lookout = false, restored = false;
    for (let i=0;i<600/dt;i++) {
      scene.getPhysicsEngine()!._step(dt);
      system.update(dt,p,Vector3.Zero(),false);
      const rf = state();
      if (rf.status === 'cleared') break;
      const pt = rf.boulderPositions[0], q = rf.timberRotation!;
      const lateral = (pt.x-p.x)*road.right.x + (pt.z-p.z)*road.right.z;
      // Rotate the log's actual long (+Y) axis, then project onto the lane's cross section.
      // A log parallel to the lane on the shoulder must not count as blocking its center.
      const axisX = 2 * (q.x*q.y - q.z*q.w);
      const axisY = 1 - 2 * (q.x*q.x + q.z*q.z);
      const axisZ = 2 * (q.y*q.z + q.x*q.w);
      const halfSpan = Math.abs(axisX*road.right.x + axisZ*road.right.z) * zone.timber!.lengthM / 2;
      if (rf.status === 'blocking' && Math.abs(axisY) < 0.55 &&
          lateral-halfSpan < -0.25 && lateral+halfSpan > 0.25 &&
          pt.y < start.boulderPositions[0].y-1.5) onRoad = true;
      if (rf.work) phases.add(rf.work.phase);
      if (rf.work?.phase === 'clearance') {
        if (scene.getTransformNodeByName('crew-lookout')?.isEnabled()) lookout = true;
        if (pt.y > p.y + 4.65) lifted = true;
        if (lifted && !restored) {
          const saved = system.getRockfallStates();
          system.loadRockfallStates(saved);
          const rotation = getTrunk()!.rotationQuaternion!;
          expect(rotation.x).toBeCloseTo(q.x,4);
          expect(rotation.y).toBeCloseTo(q.y,4);
          expect(rotation.z).toBeCloseTo(q.z,4);
          expect(rotation.w).toBeCloseTo(q.w,4);
          restored = true;
        }
      }
    }
    expect(onRoad).toBe(true);
    expect(lookout).toBe(true);
    expect(lifted && restored).toBe(true);
    expect(phases).toEqual(new Set(['dispatch','approach','clearance','inspection','return']));
    expect(state().status).toBe('cleared');
    expect(getTrunk()).toBeNull();
    expect(scene.getTransformNodeByName('crew-lookout')).toBeNull();
  } finally {
    system.dispose();
    chunk.dispose();
    scene.dispose();
    engine.dispose();
  }
});
