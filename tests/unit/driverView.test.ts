import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import vehicles from '../../src/schemas/data/vehicles.json';
import type { VehicleSpec } from '../../src/schemas/index.ts';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { buildHimachalBusBundle } from '../../src/vehicles/OriginalBusBuilder.ts';

function mockCanvas(engine: NullEngine): void {
  vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => {
    const gradient = { addColorStop: () => {} };
    const ctx: Record<string, unknown> = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
        if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (prop === 'measureText') return () => ({ width: 10 });
        if (prop === 'canvas') return { width, height };
        return () => {};
      },
      set: () => true,
    });
    return { width, height, toDataURL: () => '', getContext: () => ctx } as unknown as ReturnType<typeof engine.createCanvas>;
  });
}

describe('driver-seat view', () => {
  it.each((vehicles.vehicles as VehicleSpec[]).map((s) => [s.category, s] as const))(
    '%s: eye point at driver head, head hidden in cab, mirrors/dash present',
    (category, spec) => {
      const engine = new NullEngine();
      mockCanvas(engine);
      const scene = new Scene(engine);
      try {
        const bundle = category === 'bus'
          ? buildHimachalBusBundle(scene, spec, 'RHD', spec.primaryColor, spec.accentColor)
          : buildGarudaTruckBundle(scene, spec, 'RHD', spec.primaryColor, spec.accentColor);
        const rig = bundle.driverRig;
        // Eye point: at head height, not behind the head (pre-fix bug:
        // camera 0.37 m behind head centre filled screen with the cap).
        expect(rig.cabCameraOffset.y).toBeGreaterThan(0.95);
        expect(rig.cabCameraOffset.y).toBeLessThan(1.2);
        expect(rig.cabCameraOffset.z).toBeGreaterThan(-0.2);
        expect(rig.cabCameraOffset.z).toBeLessThan(0.15);
        // Look target ahead and slightly down: road + dash both framed.
        expect(rig.cabLookOffset.z).toBeGreaterThan(8);
        expect(rig.cabLookOffset.y).toBeLessThan(0);
        expect(rig.cabLookOffset.y).toBeGreaterThan(-0.75);
        // Head/torso occluders exist and toggle with camera mode.
        expect(rig.driverOccluderMeshes.length).toBeGreaterThan(0);
        expect(rig.driverArmPivots).toHaveLength(2);
        bundle.setCameraMode('cab');
        for (const m of rig.driverOccluderMeshes) expect(m.isVisible).toBe(false);
        bundle.setCameraMode('chase');
        for (const m of rig.driverOccluderMeshes) expect(m.isVisible).toBe(true);
        // Interior detail + mirrors + gauges wired.
        expect(rig.interiorRoot.getChildMeshes().length).toBeGreaterThan(0);
        expect(bundle.mirrors.map((m) => m.id).sort()).toEqual(['interior', 'left', 'right']);
        expect(bundle.gauges.speedNeedle).toBeTruthy();
        // Steering wheel ahead of eye point, dash ahead of wheel.
        expect(rig.steeringColumnPivot.position.z).toBeGreaterThan(rig.cabCameraAnchor.position.z);
        expect(rig.dashClusterPivot.position.z).toBeGreaterThan(rig.steeringColumnPivot.position.z);
        bundle.dispose();
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
});
