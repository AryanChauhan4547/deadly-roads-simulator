import { describe, expect, it } from 'vitest';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import {
  axleLoadShares,
  deriveDrivetrain,
  estimateTopSpeedKmh,
  fleetVehicleToSpec,
} from '../../src/fleet/fleetSpec.ts';
import { validateVehicleSpec } from '../../src/schemas/vehicle.ts';

describe('fleet catalog conversion', () => {
  it('catalog has 150 vehicles, 50 per category', () => {
    expect(FLEET_CATALOG).toHaveLength(150);
    for (const category of ['truck', 'bus', 'tractor'] as const) {
      expect(
        FLEET_CATALOG.filter((v) => v.category === category),
      ).toHaveLength(50);
    }
  });

  it('every fleet vehicle converts to a valid VehicleSpec', () => {
    for (const fleet of FLEET_CATALOG) {
      const spec = fleetVehicleToSpec(fleet);
      expect(validateVehicleSpec(spec), fleet.id).toEqual([]);
      expect(spec.id).toBe(fleet.id);
      expect(spec.category).toBe(fleet.category);
      expect(spec.axles).toHaveLength(fleet.axles.length);
      for (let i = 0; i < fleet.axles.length; i++) {
        expect(spec.axles[i].zOffsetM).toBe(fleet.axles[i].zOffsetM);
        expect(spec.axles[i].wheelRadiusM).toBe(fleet.axles[i].wheelRadiusM);
        expect(spec.axles[i].driven).toBe(fleet.axles[i].driven);
        expect(spec.axles[i].springStiffnessNPerM).toBeGreaterThan(0);
        expect(spec.axles[i].damperNsPerM).toBeGreaterThan(0);
      }
    }
  });

  it('gear ratios strictly decrease and top speed matches the catalog', () => {
    for (const fleet of FLEET_CATALOG) {
      const spec = fleetVehicleToSpec(fleet);
      for (let g = 1; g < spec.forwardGearRatios.length; g++) {
        expect(spec.forwardGearRatios[g]).toBeLessThan(
          spec.forwardGearRatios[g - 1],
        );
      }
      // Gearing is solved for catalog top speed at 92% redline, so the
      // estimate must land within rounding of the catalog figure.
      expect(
        Math.abs(estimateTopSpeedKmh(spec) - fleet.topSpeedKmh),
        fleet.id,
      ).toBeLessThanOrEqual(2);
    }
  });

  it('tractors keep tractor category and get deep low range', () => {
    const tractors = FLEET_CATALOG.filter((v) => v.category === 'tractor');
    for (const fleet of tractors) {
      const spec = fleetVehicleToSpec(fleet);
      expect(spec.category).toBe('tractor');
      expect(spec.lowRangeMultiplier).toBeGreaterThan(2.5);
      expect(['4x2', '4x4']).toContain(spec.drivetrain);
    }
  });

  it('drivetrain derivation covers 4x2/4x4/6x2/6x4/6x6', () => {
    const axle = (driven: boolean) => ({
      zOffsetM: 0,
      trackWidthM: 2,
      wheelRadiusM: 0.5,
      wheelWidthM: 0.35,
      steerable: false,
      driven,
      dualTires: false,
    });
    expect(deriveDrivetrain([axle(false), axle(true)])).toBe('4x2');
    expect(deriveDrivetrain([axle(true), axle(true)])).toBe('4x4');
    expect(deriveDrivetrain([axle(false), axle(true), axle(false)])).toBe('6x2');
    expect(deriveDrivetrain([axle(false), axle(true), axle(true)])).toBe('6x4');
    expect(deriveDrivetrain([axle(true), axle(true), axle(true)])).toBe('6x6');
  });

  it('axle load shares sum to 1 and favour the COM end', () => {
    const twoAxle = [
      { zOffsetM: 2.5, trackWidthM: 2, wheelRadiusM: 0.5, wheelWidthM: 0.35, steerable: true, driven: false, dualTires: false },
      { zOffsetM: -2.5, trackWidthM: 2, wheelRadiusM: 0.5, wheelWidthM: 0.35, steerable: false, driven: true, dualTires: true },
    ];
    const shares = axleLoadShares(twoAxle, -1.5);
    expect(shares[0] + shares[1]).toBeCloseTo(1);
    expect(shares[1]).toBeGreaterThan(shares[0]);

    const threeAxle = [
      twoAxle[0],
      { ...twoAxle[1], zOffsetM: -1.2 },
      { ...twoAxle[1], zOffsetM: -2.5 },
    ];
    const tandem = axleLoadShares(threeAxle, 0);
    expect(tandem.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(tandem[1]).toBeCloseTo(tandem[2]);
  });

  it('spring sag at working load is a sane fraction of rest length', () => {
    for (const fleet of FLEET_CATALOG) {
      const spec = fleetVehicleToSpec(fleet);
      const workingMassKg = fleet.curbWeightKg + fleet.maxPayloadKg * 0.55;
      const shares = axleLoadShares(fleet.axles, spec.centerOfMassOffset.z);
      spec.axles.forEach((axle, i) => {
        const wheelLoadN = (workingMassKg * shares[i] * 9.81) / 2;
        const sagM = wheelLoadN / axle.springStiffnessNPerM;
        const sagFraction = sagM / axle.suspensionRestLengthM;
        expect(sagFraction, `${fleet.id} axle ${i}`).toBeGreaterThan(0.1);
        expect(sagFraction, `${fleet.id} axle ${i}`).toBeLessThan(0.75);
      });
    }
  });
});
