import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import { Scene } from '@babylonjs/core/scene';
import { expect, it, vi } from 'vitest';
import { TerrainSplatPlugin } from '../../src/world/ProceduralPBRMaterials.ts';

// Exercise Babylon's actual dispatcher, not plugin.hardBindForSubMesh directly:
// a direct call passes even if the live renderer never registered the handler.
it('binds terrain rain strength and the return to dry on the active effect', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const mat = new PBRMaterial('terrain', scene);
    const tex = {} as DynamicTexture; // no texture samples in a uniform binding test
    const layer = { albedo: tex, bump: tex, uvRatio: 1, offsetU: 0, offsetV: 0 };
    const plugin = new TerrainSplatPlugin(mat, {
      rock: layer, scree: layer, mud: layer, grass: layer, asphalt: layer, snow: layer,
    });
    const setFloat = vi.fn();
    const subMesh = { effect: { setFloat } } as unknown as SubMesh;
    for (const w of [0.31, 0.9, 0]) {
      plugin.wetness = w;
      mat._callbackPluginEventHardBindForSubMesh({ subMesh });
    }
    expect(setFloat.mock.calls).toEqual([['drWetness', 0.31], ['drWetness', 0.9], ['drWetness', 0]]);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
