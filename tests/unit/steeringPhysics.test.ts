import { describe, expect, it } from 'vitest';
import {
  ackermannAngles, axleLoadsWithTransfer, bicycleYawRate, pacejkaLateralForce,
  shapeSteerInput, speedSensitiveLockRad, steeringProfile, stepSteerAngle,
  turningRadiusM,
} from '../../src/physics/SteeringPhysics.ts';

const truck = steeringProfile('truck');
const bus = steeringProfile('bus');
const tractor = steeringProfile('tractor');

describe('speed-sensitive lock (ETS2/Forza practice)', () => {
  it('full lock at crawl, tapering hard at speed', () => {
    expect(speedSensitiveLockRad(truck, 0)).toBeCloseTo(0.62, 2);
    const at30 = speedSensitiveLockRad(truck, 30 / 3.6);
    const at90 = speedSensitiveLockRad(truck, 90 / 3.6);
    expect(at30).toBeGreaterThan(0.22); expect(at30).toBeLessThan(0.34);
    expect(at90).toBeGreaterThan(0.07); expect(at90).toBeLessThan(0.15);
    expect(at90).toBeLessThan(at30);
  });
  it('bus locks less/slower than tractor', () => {
    expect(bus.steerRateRadS).toBeLessThan(truck.steerRateRadS);
    expect(tractor.maxSteerRad).toBeGreaterThan(bus.maxSteerRad);
    expect(bus.understeerGradient).toBeGreaterThan(truck.understeerGradient);
  });
});

describe('input shaping + actuator', () => {
  it('fine centre, full edge', () => {
    expect(Math.abs(shapeSteerInput(0.2))).toBeLessThan(0.2);
    expect(shapeSteerInput(1)).toBe(1); expect(shapeSteerInput(-1)).toBe(-1);
  });
  it('slew-rate limited, no teleport, no overshoot', () => {
    let a = 0;
    for (let i = 0; i < 12; i++) a = stepSteerAngle(a, 1, 0, truck, 1 / 120);
    expect(a).toBeGreaterThan(0.05); expect(a).toBeLessThan(0.62);
    for (let i = 0; i < 600; i++) a = stepSteerAngle(a, 1, 0, truck, 1 / 120);
    expect(a).toBeLessThanOrEqual(0.62); expect(a).toBeGreaterThan(0.55);
  });
  it('self-aligning return: faster at speed than standstill', () => {
    const ret = (v: number) => {
      let a = 0.4;
      for (let i = 0; i < 60; i++) a = stepSteerAngle(a, 0, v, truck, 1 / 120);
      return a;
    };
    expect(ret(15)).toBeLessThan(ret(0));
    expect(ret(15)).toBeLessThan(0.15);
  });
});

describe('Ackermann geometry', () => {
  it('inner wheel steers more, cot identity holds', () => {
    const [l, r] = ackermannAngles(0.5, 4.45, 2.0);
    expect(r).toBeGreaterThan(l); expect(l).toBeGreaterThan(0);
    const cotDiff = 1 / Math.tan(l) - 1 / Math.tan(r);
    expect(cotDiff).toBeCloseTo(2.0 / 4.45, 1);
    const [l2, r2] = ackermannAngles(-0.5, 4.45, 2.0);
    expect(Math.abs(l2)).toBeGreaterThan(Math.abs(r2));
    expect(ackermannAngles(0, 4.45, 2)).toEqual([0, 0]);
  });
  it('turning radius realistic for truck full lock', () => {
    const R = turningRadiusM(0.62, 4.45);
    expect(R).toBeGreaterThan(5); expect(R).toBeLessThan(8);
  });
});

describe('bicycle yaw + understeer + caps', () => {
  it('signs: right/left/reverse', () => {
    expect(bicycleYawRate(8, 4.45, 0.3, 0.72, truck)).toBeGreaterThan(0);
    expect(bicycleYawRate(8, 4.45, -0.3, 0.72, truck)).toBeLessThan(0);
    expect(bicycleYawRate(-3, 4.45, 0.3, 0.72, truck)).toBeLessThan(0);
  });
  it('understeer: bus yaws less than tractor at speed, same steer', () => {
    const yb = bicycleYawRate(15, 5.3, 0.15, 0.9, bus);
    const yt = bicycleYawRate(15, 2.6, 0.15, 0.9, tractor);
    expect(yb).toBeLessThan(yt);
  });
  it('roll/grip cap: lateral accel never exceeds cap', () => {
    for (const v of [5, 10, 20, 30]) {
      const r = bicycleYawRate(v, 4.45, 0.62, 0.94, truck);
      expect(Math.abs(r * v)).toBeLessThanOrEqual(truck.rollCapMs2 + 0.01);
    }
  });
  it('mud yaws less than tarmac (surface grip)', () => {
    expect(bicycleYawRate(10, 4.45, 0.4, 0.32, truck))
      .toBeLessThan(bicycleYawRate(10, 4.45, 0.4, 0.94, truck));
  });
});

describe('Pacejka-lite tyre', () => {
  it('force opposes slip, peaks then falls off', () => {
    const f = (a: number) => pacejkaLateralForce(a, 60000, 0.9, 11.5);
    expect(f(0.05)).toBeLessThan(0); expect(f(-0.05)).toBeGreaterThan(0);
    const peak = Math.max(...[0.04, 0.08, 0.12, 0.16, 0.2].map((a) => Math.abs(f(a))));
    expect(Math.abs(f(0.5))).toBeLessThan(peak);
    expect(peak).toBeLessThanOrEqual(0.9 * 60000);
    expect(peak).toBeGreaterThan(0.5 * 0.9 * 60000);
  });
  it('mud grip far below tarmac; load sensitivity sub-linear', () => {
    const mud = Math.abs(pacejkaLateralForce(0.12, 60000, 0.32, 11.5));
    const tar = Math.abs(pacejkaLateralForce(0.12, 60000, 0.94, 11.5));
    expect(mud).toBeLessThan(tar * 0.5);
    const f1 = Math.abs(pacejkaLateralForce(0.12, 40000, 0.9, 11.5));
    const f2 = Math.abs(pacejkaLateralForce(0.12, 80000, 0.9, 11.5));
    expect(f2).toBeLessThan(f1 * 2);
  });
});

describe('weight transfer', () => {
  it('braking loads front, accelerating loads rear, sums sane', () => {
    const [fb, rb] = axleLoadsWithTransfer(12000, truck, 4.45, -4, 0, 2);
    const [fa, ra] = axleLoadsWithTransfer(12000, truck, 4.45, 2, 0, 2);
    expect(fb).toBeGreaterThan(fa); expect(ra).toBeGreaterThan(rb);
    expect(fb + rb).toBeCloseTo(12000 * 9.81, -3);
  });
});
