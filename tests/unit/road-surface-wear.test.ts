import { Ray } from '@babylonjs/core/Culling/ray';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { compactedWheelPath } from '../../src/world/RoadSurfaceWear.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';

it('keeps paired world-scale wheel bands, loose crown, and dry edge under irregular wear', () => {
  for (const n of [-0.75, 0, 0.75]) {
    for (const patch of [0, 0.5, 1]) {
      const center = n * 0.21 + (patch - 0.5) * 0.12;
      const f = (lat: number) => compactedWheelPath(center + lat, 0.8, n, patch);
      expect(f(-1.03)).toBeGreaterThan(0.6);
      expect(f(1.03)).toBeCloseTo(f(-1.03));
      expect(f(0)).toBe(0);
      expect(f(2)).toBe(0);
      expect(compactedWheelPath(center + 1.03, 0, n, patch)).toBe(0);
    }
  }
});

it('keeps the mesh opaque and wear under both original driving tracks, also at an inland flare', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const graph = createHimalayanRoadGraphSampler();
  const field = new MountainHeightField(graph);
  const material = new PBRMaterial('road', scene);
  const builder = new TerrainChunkBuilder(scene, field, {
    terrainMaterial: material,
  } as unknown as ProceduralPBRMaterials, new FloatingOriginManager());
  const chunk = builder.buildChunk(0, 0, 0, 0);
  try {
    expect(chunk.mesh.hasVertexAlpha).toBe(false);
    expect(chunk.mesh.material).toBe(material);
    expect(Boolean(material.needAlphaBlendingForMesh(chunk.mesh))).toBe(false);
    const indices = chunk.mesh.getIndices()!;
    const colors = chunk.mesh.getVerticesData(VertexBuffer.ColorKind)!;
    for (const s of [0.035, 0.10, 0.16, 0.19]) {
      const sample = graph.sampleSegment('seg-main-01', s);
      const wearAt = (lat: number) => {
        const x = sample.worldPos.x + lat * sample.right.x;
        const z = sample.worldPos.z + lat * sample.right.z;
        const hit = new Ray(new Vector3(x, 300, z), Vector3.Down()).intersectsMesh(chunk.mesh);
        expect(hit.hit, 'expected the real terrain at ' + s + '/' + lat).toBe(true);
        const i = hit.faceId * 3;
        return colors[indices[i] * 4 + 3] * hit.bu +
          colors[indices[i+1] * 4 + 3] * hit.bv +
          colors[indices[i+2] * 4 + 3] * (1 - hit.bu - hit.bv);
      };
      const leftWear = wearAt(-1.03), rightWear = wearAt(1.03);
      expect(leftWear).toBeGreaterThan(0.26);
      expect(rightWear).toBeGreaterThan(0.26);
      expect(wearAt(0)).toBeLessThan(0.03);
      expect(wearAt(-2)).toBeLessThan(0.07);
      expect(wearAt(2)).toBeLessThan(0.07);
      if (s === 0.19) {
        // Authored shelf genuinely widens; the road underneath is still
        // drivable rather than a visual stripe clamped at a phantom edge.
        const inner = field.sampleSurfaceInfo(sample.worldPos.x - sample.right.x * 2.6,
          sample.worldPos.z - sample.right.z * 2.6);
        expect(inner.distToRoadEdgeM).toBeLessThan(-0.3);
      }
    }
  } finally {
    chunk.dispose();
    scene.dispose();
    engine.dispose();
  }
});
