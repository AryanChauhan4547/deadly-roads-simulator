import { describe, expect, it } from 'vitest';
import { computeTargetYawRate } from '../../src/physics/HeavyVehiclePhysics.ts';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { instrumentFraction, dialNeedleAngle, formatCabReadout } from '../../src/vehicles/dashboardInstruments.ts';
import { GRAPHICS_PRESET_PROFILES } from '../../src/engine/GraphicsPresetManager.ts';

/** M8 parameterized QA matrix (Aryan: "1000 tests, fail = restart from 0"
 * implemented as: any failure -> fix root cause -> rerun FULL suite). */

describe('M8 steering matrix (end-result yaw sign/magnitude)', () => {
  const speeds = [2, 5, 8, 12, 18, 25];
  const steers = [0.1, 0.25, 0.45, 0.6];
  const wheelbases = [3.2, 4.45, 5.8];
  for (const v of speeds) for (const s of steers) for (const wb of wheelbases) {
    it(`v=${v} steer=${s} wb=${wb}: left/right/reverse signs`, () => {
      expect(computeTargetYawRate(v, wb, s, 0.72)).toBeGreaterThan(0);
      expect(computeTargetYawRate(v, wb, -s, 0.72)).toBeLessThan(0);
      expect(computeTargetYawRate(-v, wb, s, 0.72)).toBeLessThan(0);
      expect(computeTargetYawRate(-v, wb, -s, 0.72)).toBeGreaterThan(0);
      // grip cap: yaw rate bounded
      expect(Math.abs(computeTargetYawRate(v, wb, s, 0.72))).toBeLessThan(1.2);
    });
  }
  it('zero steer / zero speed = zero yaw', () => {
    expect(computeTargetYawRate(10, 4.45, 0, 0.72)).toBe(0);
    expect(computeTargetYawRate(0, 4.45, 0.5, 0.72)).toBe(0);
  });
});

describe('M8 fleet matrix (every vehicle sane)', () => {
  it('catalog has 150 vehicles, 50/50/50', () => {
    expect(FLEET_CATALOG.length).toBe(150);
    for (const c of ['truck', 'bus', 'tractor'] as const)
      expect(FLEET_CATALOG.filter((v) => v.category === c).length).toBe(50);
  });
  for (const v of FLEET_CATALOG) {
    it(`${v.id}: dims/mass/power/axles sane`, () => {
      expect(v.lengthM).toBeGreaterThan(2); expect(v.lengthM).toBeLessThan(15);
      expect(v.widthM).toBeGreaterThan(1.2); expect(v.widthM).toBeLessThan(3.2);
      expect(v.curbWeightKg).toBeGreaterThan(800); expect(v.curbWeightKg).toBeLessThan(40000);
      expect(v.axles.length).toBeGreaterThanOrEqual(2);
      for (const a of v.axles) { expect(a.wheelRadiusM).toBeGreaterThan(0.25); expect(a.wheelRadiusM).toBeLessThan(0.9); }
    });
  }
});

describe('M8 dashboard matrix', () => {
  for (const speed of [0, 10, 30, 60, 90, 120]) for (const rpm of [0, 650, 1500, 2500]) {
    it(`readout speed=${speed} rpm=${rpm}`, () => {
      const r = formatCabReadout(speed, rpm, 3);
      expect(r.speed).toBe(String(speed)); expect(r.rpm).toBe(String(rpm)); expect(r.gear).toBe('3');
      expect(instrumentFraction(speed, 120)).toBeCloseTo(speed / 120);
      expect(Number.isFinite(dialNeedleAngle(rpm, 3000))).toBe(true);
    });
  }
  it('gear labels R/N/forward, invalid safe', () => {
    expect(formatCabReadout(0, 650, -1).gear).toBe('R');
    expect(formatCabReadout(0, 650, 0).gear).toBe('N');
    expect(formatCabReadout(NaN, NaN, -5).speed).toBe('—');
  });
});

describe('M8 graphics preset budget (Cinematic 60 FPS optimization)', () => {
  it('Cinematic is highest tier but within optimized budget', () => {
    const c = GRAPHICS_PRESET_PROFILES.Cinematic;
    expect(c.shadowMapSize).toBeLessThanOrEqual(2048);
    expect(c.shadowCascadeCount).toBeLessThanOrEqual(3);
    expect(c.pipelineSamples).toBeLessThanOrEqual(2);
    expect(c.maxDevicePixelRatio).toBeLessThanOrEqual(1.5);
    expect(c.mirrorStaggered).toBe(true);
    expect(c.ssaoEnabled).toBe(true); expect(c.bloomEnabled).toBe(true);
  });
  for (const [name, p] of Object.entries(GRAPHICS_PRESET_PROFILES)) {
    it(`${name}: sane profile`, () => {
      expect(p.hardwareScalingLevel).toBeGreaterThan(0.4);
      expect(p.shadowMapSize).toBeGreaterThanOrEqual(512);
      expect(p.exposure).toBeGreaterThan(0.5); expect(p.exposure).toBeLessThan(2);
    });
  }
});
