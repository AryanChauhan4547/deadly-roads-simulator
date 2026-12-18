import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Scene } from '@babylonjs/core/scene';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { TerrainChunkBuilder, CHUNK_SIZE_M } from '../../src/world/TerrainChunkBuilder.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { describe, expect, it } from 'vitest';
import { buildOpeningPineCanopy, useOpeningPineCanopy } from '../../src/world/OpeningPineCanopy.ts';

describe('opening forest art', () => {
  it('uses the opening crowns only in nearby LOD0 chunks', () => {
    const start = { x: 1200, y: 100, z: -1800 };
    const close = { x: 1250, y: 200, z: -1750 };
    expect(useOpeningPineCanopy(0, close, start)).toBe(true);
    expect(useOpeningPineCanopy(1, close, start)).toBe(false);
    expect(useOpeningPineCanopy(0, { x: 2000, y: 100, z: -1800 }, start)).toBe(false);
    expect(useOpeningPineCanopy(0, close, null)).toBe(false);
  });

  it('uses one closed, outward-facing crown within the previous triangle budget', () => {
    const { positions, indices, normals, uvs, colors } = buildOpeningPineCanopy(43);
    const vertexCount = positions!.length / 3;
    expect(vertexCount).toBe(74);
    expect(indices!.length / 3).toBe(144);
    expect(uvs!.length).toBe(vertexCount * 2);
    expect(colors!.length).toBe(vertexCount * 4);
    expect(Array.from(normals!).every(Number.isFinite)).toBe(true);
    expect(normals![(vertexCount - 2) * 3 + 1]).toBeLessThan(-0.5);
    expect(normals![(vertexCount - 1) * 3 + 1]).toBeGreaterThan(0.5);

    const edges = new Map<string, number>();
    for (let t = 0; t < indices!.length; t += 3) {
      const corners = [indices![t], indices![t + 1], indices![t + 2]];
      for (let i = 0; i < 3; i++) {
        const key = [corners[i], corners[(i + 1) % 3]].sort().join(',');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every((count) => count === 2)).toBe(true);
  });

  it('mounts one indexed canopy batch in the real depot chunk', () => {
    const engine = new NullEngine();
    // NullEngine provides CPU buffers; enable the instancing capability for
    // this wiring test without claiming any GPU/visual verification.
    engine.getCaps().instancedArrays = true;
    const scene = new Scene(engine);
    const material = new PBRMaterial('test-tree', scene);
    const materials = {
      terrainMaterial: material,
      pineTrunkMaterial: material,
      pineFoliageMaterial: material,
      shrubMaterial: material,
      boulderMaterial: material,
    } as ProceduralPBRMaterials;
    const field = new MountainHeightField(createHimalayanRoadGraphSampler());
    const start = field.getRouteStart()!;
    const builder = new TerrainChunkBuilder(scene, field, materials, new FloatingOriginManager());
    const chunk = builder.buildChunk(Math.floor(start.x / CHUNK_SIZE_M), Math.floor(start.z / CHUNK_SIZE_M), 0);
    try {
      const canopy = chunk.childMeshes.filter((mesh) => mesh.name.endsWith('_pine_canopies'));
      expect(canopy).toHaveLength(1);
      expect(canopy[0].getTotalVertices()).toBe(74);
      expect(canopy[0].getTotalIndices() / 3).toBe(144);
      expect(canopy[0].thinInstanceCount).toBeGreaterThan(0);
      expect(canopy[0].material).toBe(material);
      expect(canopy[0].isPickable).toBe(false);
      expect(canopy[0].physicsBody ?? null).toBeNull();
    } finally {
      chunk.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps a deterministic but non-symmetrical layered silhouette', () => {
    const data = buildOpeningPineCanopy(123);
    expect(data.positions).toEqual(buildOpeningPineCanopy(123).positions);
    expect(data.positions).not.toEqual(buildOpeningPineCanopy(124).positions);
    const radiusAt = (ring: number, side: number) => {
      const index = ((ring * 8) + side) * 3;
      return Math.hypot(data.positions![index], data.positions![index + 2]);
    };
    expect(radiusAt(1, 0)).toBeGreaterThan(radiusAt(2, 0));
    expect(radiusAt(3, 0)).toBeGreaterThan(radiusAt(4, 0));
    expect(new Set(Array.from({ length: 8 }, (_, side) => radiusAt(1, side))).size).toBeGreaterThan(4);
  });
});
