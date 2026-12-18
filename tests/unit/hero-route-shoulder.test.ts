import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import type { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { buildRoadsideDetail, type RoadCenterlineSample } from '../../src/world/HeroRouteDetail.ts';

it.each([['both', 0], ['left', 1], ['right', 1]] as const)(
  'puts markers only on inland shoulders (cliff: %s)',
  (cliffSide, expectedMarkers) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const parent = new Mesh('chunk', scene);
      const probes: number[] = [];
      const terrain = { sampleSurfaceInfo(x: number) {
        probes.push(x);
        return { isRoad: false, distToRoadEdgeM: 1.75, height: cliffSide === 'both' ? -15 : 0 };
      } } as unknown as MountainHeightField;
      // >26 m skips retaining wall interpolation; <62 m avoids sign spawning.
      const samples: RoadCenterlineSample[] = [0, 30].map(z => ({
        x: 0, y: 0, z, halfWidth: 2, cliffSide, surface: 'gravel',
        tangentX: 0, tangentZ: 1, rightX: 1, rightZ: 0, arcM: z,
      }));
      const detail = buildRoadsideDetail(scene, terrain, {} as ProceduralPBRMaterials,
        samples, { x: 0, y: 0, z: 0 }, parent, 'ridge', () => 0.75);
      expect(detail.milestones).toBe(expectedMarkers);
      expect(probes).toEqual(cliffSide === 'both' ? [] : [cliffSide === 'left' ? 3.75 : -3.75]);
    } finally { scene.dispose(); engine.dispose(); }
  },
);

it('never places retaining masonry on a natural shoulder even if the bank rises immediately behind it', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const terrain = { sampleSurfaceInfo(x: number) {
      const clearance = -x - 3.35;
      return { isRoad: clearance <= 0, distToRoadEdgeM: clearance, height: clearance <= 0 ? 0 : 1 };
    } } as unknown as MountainHeightField;
    const samples: RoadCenterlineSample[] = [0, 10].map(z => ({
      x: 0, y: 0, z, halfWidth: 2, cliffSide: 'right', surface: 'gravel',
      tangentX: 0, tangentZ: 1, rightX: 1, rightZ: 0, arcM: z,
    }));
    const detail = buildRoadsideDetail(scene, terrain, {} as ProceduralPBRMaterials,
      samples, { x: 0, y: 0, z: 0 }, new Mesh('natural-widening', scene), 'natural-widening', () => 0.75);
    expect(detail.wallSegments).toBe(0);
  } finally { scene.dispose(); engine.dispose(); }
});
