import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { CHUNK_SIZE_M, TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { vehicleImmersionM } from '../../src/world/FordSurface.ts';

describe('Himalayan fords', () => {
  const graph = createHimalayanRoadGraphSampler();
  const field = new MountainHeightField(graph);
  for (const ford of field.getWaterCrossings()) {
    const point = (fraction: number) =>
      graph.sampleSegment(ford.segmentId, ford.sStart + (ford.sEnd - ford.sStart) * fraction);

    it(`${ford.id}: samples actual bed depth, excludes dry banks, and ramps on entry`, () => {
      const center = point(0.5), shallow = field.getWaterCrossingAt(point(0.12).worldPos);
      const deep = field.getWaterCrossingAt(center.worldPos);
      expect(shallow.depthM).toBeGreaterThan(0);
      expect(shallow.depthM).toBeLessThan(deep.depthM * 0.55);
      expect(deep.depthM).toBeCloseTo(deep.waterSurfaceY - field.sampleGroundHeight(center.worldPos.x, center.worldPos.z), 7);
      expect(field.getWaterCrossingAt(point(-0.01).worldPos).depthM).toBe(0);
      expect(field.getWaterCrossingAt(point(1.01).worldPos).depthM).toBe(0);
      for (const side of [-1, 1]) {
        const offset = (center.widthM * 0.5 + 1) * side;
        expect(field.getWaterCrossingAt({
          x: center.worldPos.x + center.right.x * offset, y: center.worldPos.y, z: center.worldPos.z + center.right.z * offset,
        }).inWater).toBe(false);
      }
      expect(vehicleImmersionM(deep, deep.waterSurfaceY + 0.1)).toBe(0);
      expect(vehicleImmersionM(deep, deep.waterSurfaceY - 0.12)).toBeCloseTo(0.12);
      expect(vehicleImmersionM(deep, deep.waterSurfaceY - 5)).toBe(deep.depthM);
    });

    it(`${ford.id}: rendered mesh rays agree with the physics surface as grade and offset vary`, () => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      try {
        const origin = new FloatingOriginManager();
        const mat = new StandardMaterial('test', scene);
        const builder = new TerrainChunkBuilder(scene, field, { terrainMaterial: mat, waterCrossingMaterial: mat } as unknown as ProceduralPBRMaterials, origin);
        const chunk = builder.buildChunk(Math.floor(ford.centerWorldPos.x / CHUNK_SIZE_M), Math.floor(ford.centerWorldPos.z / CHUNK_SIZE_M), 0, 0);
        const water = chunk.childMeshes.filter(mesh => mesh.name.endsWith(ford.id));
        expect(water).toHaveLength(1);
        expect(water[0].getTotalVertices()).toBeLessThanOrEqual(4 * 97);
        expect(water[0].hasVertexAlpha).toBe(true);
        water[0].computeWorldMatrix(true);
        const heights: number[] = [];
        let bedSamples = 0;
        for (const fraction of [0.22, 0.5, 0.78]) {
          const sample = point(fraction);
          for (const offset of [-0.8, 0.8]) {
            const x = sample.worldPos.x + sample.right.x * offset, z = sample.worldPos.z + sample.right.z * offset;
            const q = field.getWaterCrossingAt({ x, y: sample.worldPos.y, z });
            expect(q.inWater).toBe(true);
            const local = origin.worldToLocal({ x, y: q.waterSurfaceY + 3, z });
            const ray = new Ray(new Vector3(local.x, local.y, local.z), Vector3.Down());
            const hit = ray.intersectsMesh(water[0]).pickedPoint;
            expect(hit).not.toBeNull();
            expect(origin.localToWorld(hit!).y).toBeCloseTo(q.waterSurfaceY, 4);
            // This ford mesh can extend into a neighbouring streamed chunk.
            // Where this LOD0 collider is resident, compare its actual picked bed
            // too (its terrain triangulation is a finite-resolution approximation).
            if (x > chunk.spec.boundsMin.x && x < chunk.spec.boundsMax.x
              && z > chunk.spec.boundsMin.z && z < chunk.spec.boundsMax.z) {
              const bedHit = ray.intersectsMesh(chunk.mesh).pickedPoint;
              expect(bedHit).not.toBeNull();
              expect(Math.abs((hit!.y - bedHit!.y) - q.depthM)).toBeLessThan(0.06);
              bedSamples++;
            }
            heights.push(q.waterSurfaceY);
          }
        }
        expect(bedSamples).toBeGreaterThan(0);
        expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.4);
        chunk.dispose();
      } finally {
        scene.dispose();
        engine.dispose();
      }
    });
  }
});
