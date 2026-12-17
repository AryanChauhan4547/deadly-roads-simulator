import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { expect, it } from 'vitest';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';

it('keeps the active collider source mesh under both tire paths at the first bend', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const field = new MountainHeightField(createHimalayanRoadGraphSampler());
  const origin = new FloatingOriginManager();
  const builder = new TerrainChunkBuilder(scene, field, {terrainMaterial: new StandardMaterial("test",scene)} as unknown as ProceduralPBRMaterials, origin);
  const chunk = builder.buildChunk(0,0,0,0);
  let samples = 0;
  for (let z = 25; z < 120; z += 3) {
    for (let x = 0.25; x < 32; x += 0.5) {
      const info = field.sampleSurfaceInfo(x,z);
      if (info.distToRoadEdgeM > -0.35) continue;
      const ray = new Ray(new Vector3(x,100,z),Vector3.Down());
      const hit = ray.intersectsMesh(chunk.mesh).pickedPoint;
      expect(hit, JSON.stringify({x,z,info})).toBeTruthy();
      expect(Math.abs(origin.localToWorld(hit!).y - info.roadY)).toBeLessThan(0.05);
      samples++;
    }
  }
  expect(samples).toBeGreaterThan(120);
  chunk.dispose();
  scene.dispose();
  engine.dispose();
});
