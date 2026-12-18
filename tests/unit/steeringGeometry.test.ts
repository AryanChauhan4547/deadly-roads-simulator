import { describe, expect, it } from 'vitest';
import { ackermannWheelSteerRad, stepSteeringRackRad } from '../../src/physics/steeringGeometry.ts';
import vehicleCatalog from '../../src/schemas/data/vehicles.json' with { type: 'json' };

describe('Ackermann road-wheel geometry', () => {
  for (const vehicle of vehicleCatalog.vehicles) {
    const frontAxle = vehicle.axles.find((axle) => axle.steerable)!;
    const halfTrack = frontAxle.trackWidthM / 2;
    const wheelbase = vehicle.wheelbaseM;

    it(`${vehicle.id} centers both wheels at neutral`, () => {
      expect(ackermannWheelSteerRad(0, wheelbase, -halfTrack)).toBe(0);
      expect(ackermannWheelSteerRad(0, wheelbase, halfTrack)).toBe(0);
    });

    it(`${vehicle.id} steers the inner tire more and shares an instant turn center`, () => {
      for (const center of [0.1, 0.3, 0.6]) {
        const left = ackermannWheelSteerRad(center, wheelbase, -halfTrack);
        const right = ackermannWheelSteerRad(center, wheelbase, halfTrack);
        const turnCenter = wheelbase / Math.tan(center);

        expect(left).toBeGreaterThan(0);
        expect(left).toBeLessThan(center);
        expect(right).toBeGreaterThan(center);
        expect(-halfTrack + wheelbase / Math.tan(left)).toBeCloseTo(turnCenter, 8);
        expect(halfTrack + wheelbase / Math.tan(right)).toBeCloseTo(turnCenter, 8);
        expect(ackermannWheelSteerRad(-center, wheelbase, -halfTrack)).toBeCloseTo(-right, 10);
        expect(ackermannWheelSteerRad(-center, wheelbase, halfTrack)).toBeCloseTo(-left, 10);
      }
    });
  }
});

describe('heavy vehicle rack response', () => {
  const dt = 1 / 120;

  it('limits initial lock on a full digital step, but reaches near-full lock for hairpins', () => {
    let steer = 0;
    for (let i = 0; i < 12; i++) steer = stepSteeringRackRad(steer, 0.6, dt);
    expect(steer).toBeGreaterThan(0.14);
    expect(steer).toBeLessThanOrEqual(0.176);
    for (let i = 0; i < 72; i++) steer = stepSteeringRackRad(steer, 0.6, dt);
    expect(steer).toBeGreaterThan(0.55);
    expect(steer).toBeLessThan(0.6);
  });

  it('recenters without overshoot and caps sudden opposite inputs', () => {
    let steer = 0.5;
    expect(stepSteeringRackRad(steer, -0.5, dt)).toBeCloseTo(steer - 1.75 * dt);
    for (let i = 0; i < 60; i++) steer = stepSteeringRackRad(steer, 0, dt);
    expect(steer).toBeGreaterThan(0);
    expect(steer).toBeLessThan(0.015);
  });
});
