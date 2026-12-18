import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Particle } from '@babylonjs/core/Particles/particle';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { Scene } from '@babylonjs/core/scene';
import { expect, it, vi } from 'vitest';
import type { HeavyVehiclePhysics } from '../../src/physics/HeavyVehiclePhysics.ts';
import type { VehicleMeshBundle } from '../../src/vehicles/VehicleMeshTypes.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { FordContactSpray, fordSprayRate, wetContactSurface } from '../../src/world/FordContactSpray.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const field = new MountainHeightField(createHimalayanRoadGraphSampler());
const ford = field.getWaterCrossings()[0];

it('uses the actual sloping ford surface, rejecting an airborne, dry-bank or above-water contact', () => {
  const {x, z} = ford.centerWorldPos;
  const bed = field.sampleGroundHeight(x, z);
  const height = field.getWaterCrossingAt(ford.centerWorldPos).waterSurfaceY;
  expect(wetContactSurface(ford.surface, true, x, bed, z)).toBeCloseTo(height);
  expect(wetContactSurface(ford.surface, false, x, bed, z)).toBeNull();
  expect(wetContactSurface(ford.surface, true, x, height - 0.012, z)).toBeNull();
  expect(wetContactSurface(ford.surface, true, ford.surface.maxX + 1, bed, z)).toBeNull();
});

it('sprays only above rest and immersion thresholds, scaling with speed, depth, slip and quality', () => {
  expect(fordSprayRate(0.5, 0.7, 1, 1)).toBe(0);
  expect(fordSprayRate(10, 0, 1, 1)).toBe(0);
  expect(fordSprayRate(10, 0.5, 1, 0)).toBe(0);
  const trickle = fordSprayRate(2, 0.06, 0.1, 0.3);
  expect(trickle).toBeGreaterThan(0);
  expect(fordSprayRate(8, 0.06, 0.1, 0.3)).toBeGreaterThan(trickle);
  expect(fordSprayRate(2, 0.2, 0.1, 0.3)).toBeGreaterThan(trickle);
  expect(fordSprayRate(2, 0.06, 0.9, 0.3)).toBeGreaterThan(trickle);
  expect(fordSprayRate(2, 0.06, 0.1, 0.85)).toBeGreaterThan(trickle);
  expect(fordSprayRate(500, 50, 100, 100)).toBe(45);
});

it('lazily creates one capped Babylon effect, follows reverse motion and clears it on vehicle swaps', () => {
  const ctx = { createRadialGradient: () => ({addColorStop() { /* canvas stub */ }}), fillRect() {} };
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const origin = new FloatingOriginManager();
  const system = new FordContactSpray(scene, origin, [ford.surface]);
  try {
    const root = new TransformNode('test root', scene);
    const hub = new TransformNode('test hub', scene);
    hub.parent = root;
    hub.position.set(0, 0.5, 0);
    const vehicle = {
      chassisRoot: root, wheels: [{ steerPivot: hub, wheelRadiusM: 0.5, side: 'right' }],
    } as unknown as VehicleMeshBundle;
    let v = 0;
    const getLinearVelocity = vi.fn(() => ({x: 0,y: 0,z: v}));
    const wheelGrounded = [true];
    const physics = {
      wheelGrounded, spec: {lengthM: 8}, getLinearVelocity, getTelemetry: () => ({slipRatio: 0}),
    } as unknown as HeavyVehiclePhysics;
    system.update(vehicle, physics, 1);
    expect(getLinearVelocity).not.toHaveBeenCalled();
    expect(scene.particleSystems).toHaveLength(0);

    const {x, z} = ford.centerWorldPos;
    const pos = origin.worldToLocal({x, y: field.sampleGroundHeight(x, z), z});
    root.position.set(pos.x, pos.y, pos.z);
    system.update(vehicle, physics, 1);
    expect(scene.particleSystems).toHaveLength(0);
    v = 6;
    system.update(vehicle, physics, 0.3);
    expect(scene.particleSystems).toHaveLength(1);
    const particles = scene.particleSystems[0] as ParticleSystem;
    expect(particles.getCapacity()).toBe(96);
    expect(particles.emitRate).toBeGreaterThan(0);
    const low = particles.emitRate;
    const droplet = new Particle(particles);
    const initialDirection = new Vector3();
    particles.startDirectionFunction!(Matrix.Identity(), initialDirection, droplet, false);
    expect(initialDirection.z).toBeLessThan(0);
    particles.startPositionFunction!(Matrix.Identity(), droplet.position, droplet, false);
    expect(origin.localToWorld(droplet.position).y).toBeCloseTo(
      field.getWaterCrossingAt(ford.centerWorldPos).waterSurfaceY + 0.018);
    particles.particles.push(droplet);
    v = -6;
    system.update(vehicle, physics, 0.85);
    expect(particles.emitRate).toBeGreaterThan(low);
    particles.startDirectionFunction!(Matrix.Identity(), initialDirection, droplet, false);
    expect(initialDirection.z).toBeGreaterThan(0);
    const oldX = origin.localToWorld(droplet.position).x;
    origin.forceRebase({x: 1, y: 0, z: 0});
    expect(origin.localToWorld(droplet.position).x).toBeCloseTo(oldX, 7);
    root.position.x -= 1;
    wheelGrounded[0] = false;
    system.update(vehicle, physics, 0.85);
    expect(particles.emitRate).toBe(0);
    wheelGrounded[0] = true;
    system.update(vehicle, physics, 0.85);
    expect(particles.emitRate).toBeGreaterThan(0);
    system.reset();
    expect(particles.emitRate).toBe(0);
    expect(particles.particles).toHaveLength(0);
  } finally {
    system.dispose();
    scene.dispose();
    engine.dispose();
    canvas.mockRestore();
  }
});
