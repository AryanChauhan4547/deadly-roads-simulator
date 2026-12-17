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
