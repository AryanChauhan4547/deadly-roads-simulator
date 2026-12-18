import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import vehicles from '../../src/schemas/data/vehicles.json';
import type { VehicleSpec } from '../../src/schemas/index.ts';
import { createDashboardWithNeedles, type SharedVehicleMaterials } from '../../src/vehicles/VehicleBuilderShared.ts';
import { dialMarkAngle, dialNeedleAngle, formatCabReadout, instrumentFraction } from '../../src/vehicles/dashboardInstruments.ts';

describe('cab instruments', () => {
  it.each([100, 110, 2500, 3000, 115, 120])(
    'aligns the mesh needles and printed tick marks across the %i scale',
    (max) => {
      for (const value of [0, max * 0.2, max / 2, max * 0.75, max]) {
        const mark = dialMarkAngle(value, max);
        const needle = dialNeedleAngle(value, max);
        expect(-Math.sin(needle)).toBeCloseTo(Math.cos(mark), 7);
        expect(Math.cos(needle)).toBeCloseTo(-Math.sin(mark), 7);
      }
    },
  );

  it('sweeps clockwise, shows actual idle above zero, and pegs safely', () => {
    expect(dialNeedleAngle(0, 110)).toBeCloseTo(Math.PI * 0.75);
    expect(dialNeedleAngle(55, 110)).toBeCloseTo(0);
    expect(dialNeedleAngle(110, 110)).toBeCloseTo(-Math.PI * 0.75);
    expect(dialNeedleAngle(650, 2500)).toBeLessThan(dialNeedleAngle(0, 2500));
    expect(dialNeedleAngle(4000, 2500)).toBe(dialNeedleAngle(2500, 2500));
    expect(instrumentFraction(Number.NaN, 120)).toBe(0);
    expect(instrumentFraction(500, 0)).toBe(0);
  });

  it('shows actual live readings, with reverse and neutral distinct, and no made-up startup values', () => {
    expect(formatCabReadout(8.4, 1749, 1)).toEqual({ speed: '8', rpm: '1749', gear: '1' });
    expect(formatCabReadout(165.6, 2487, 5)).toEqual({ speed: '166', rpm: '2487', gear: '5' });
    expect(formatCabReadout(-3.7, 667, -1)).toEqual({ speed: '4', rpm: '667', gear: 'R' });
    expect(formatCabReadout(0, 650, 0)).toEqual({ speed: '0', rpm: '650', gear: 'N' });
    expect(formatCabReadout(NaN, NaN, NaN)).toEqual({ speed: '—', rpm: '—', gear: '—' });
  });
});

describe('mounted dashboard', () => {
  it.each((vehicles.vehicles as VehicleSpec[]).map(spec => [spec.category, spec] as const))(
    'builds a driver-facing, live instrument cluster for the %s',
    (_category, spec) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      // NullEngine does not need a native canvas for the mesh under test.
      const noop = () => {};
      const fillText = vi.fn();
      vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => ({
        width,
        height,
        toDataURL: () => '',
        getContext: () => ({
          fillRect: noop, clearRect: noop, fillText, beginPath: noop, arc: noop, fill: noop,
          stroke: noop, moveTo: noop, lineTo: noop,
          createRadialGradient: () => ({ addColorStop: noop }),
        }),
      }) as unknown as ReturnType<typeof engine.createCanvas>);
      try {
        const parent = new TransformNode('cab', scene);
        const surface = new PBRMaterial('interior trim', scene);
        const mats = {
          interiorTrimMat: surface, panelGapMat: surface, darkSteelMat: surface,
        } as SharedVehicleMaterials;
        const gauges = createDashboardWithNeedles(scene, spec.id, parent, spec, mats, []);
        const face = scene.getMeshByName(`${spec.id}-dash-face`)!;
        const lcd = scene.getMeshByName(`${spec.id}-dash-readout`)!;
        expect(face.parent).toBe(parent);
        expect(face.rotation.y).toBe(0);
        expect(face.getVerticesData(VertexBuffer.NormalKind)?.slice(0, 3)).toEqual([0, 0, -1]);
        expect(lcd.parent).toBe(parent);
        expect(lcd.position.z).toBeLessThan(face.position.z);
        expect(gauges.rpmMax).toBeGreaterThanOrEqual(spec.redlineRpm);
        fillText.mockClear();
        gauges.updateReadout(23.8, 1650, 2);
        expect(fillText.mock.calls.map(([label]) => label)).toEqual(['24', 'KM/H', '2', '1650 RPM']);
        fillText.mockClear();
        gauges.updateReadout(23.8, 1650, 2);
        expect(fillText).not.toHaveBeenCalled();
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
});
