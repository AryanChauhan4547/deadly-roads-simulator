import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import {
  instantiateGlb,
  parseGlbBuffer,
} from '../../src/fleet/GlbVehicleLoader.ts';

function loadSample(modelPath: string) {
  const buffer = readFileSync(join(process.cwd(), 'public', modelPath));
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
  return parseGlbBuffer(modelPath, arrayBuffer);
}

describe('minimal GLB loader against generated fleet models', () => {
  it('parses and instantiates truck, bus and tractor samples', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const samples = [
      FLEET_CATALOG.find((v) => v.category === 'truck')!,
      FLEET_CATALOG.find((v) => v.category === 'bus')!,
      FLEET_CATALOG.find((v) => v.category === 'tractor')!,
      // A 3-axle truck for wheel_a2 nodes.
      FLEET_CATALOG.find((v) => v.axles.length === 3)!,
    ];
    for (const fleet of samples) {
      const parsed = loadSample(fleet.modelPath);
      const instance = instantiateGlb(scene, parsed, `test-${fleet.id}`);
      expect(instance.meshes.length, fleet.id).toBeGreaterThan(4);
      expect(instance.materialsByName.has('paint'), fleet.id).toBe(true);
      expect(instance.materialsByName.has('glass'), fleet.id).toBe(true);
      expect(instance.materialsByName.has('light_head'), fleet.id).toBe(true);
      expect(instance.materialsByName.has('light_tail'), fleet.id).toBe(true);
      fleet.axles.forEach((axle, i) => {
        for (const side of ['L', 'R'] as const) {
          const node = instance.nodesByName.get(`wheel_a${i}_${side}`);
          expect(node, `${fleet.id} wheel_a${i}_${side}`).toBeDefined();
          // Contract: left wheels at -X, authored position matches spec.
          expect(Math.sign(node!.position.x)).toBe(side === 'L' ? -1 : 1);
          expect(node!.position.z).toBeCloseTo(axle.zOffsetM, 2);
          expect(node!.position.y).toBeCloseTo(axle.wheelRadiusM, 2);
        }
      });
      const totalVertices = instance.meshes.reduce(
        (sum, m) => sum + m.getTotalVertices(),
        0,
      );
      expect(totalVertices).toBeGreaterThan(500);
      instance.dispose();
    }
    scene.dispose();
    engine.dispose();
  });

  it('rejects non-GLB data with a clear error', () => {
    expect(() =>
      parseGlbBuffer('bad.glb', new ArrayBuffer(64)),
    ).toThrow(/bad magic/);
  });
});
