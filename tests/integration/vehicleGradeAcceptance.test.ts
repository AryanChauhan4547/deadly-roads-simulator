// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery, type VehicleControlInput } from '../../src/physics/HeavyVehiclePhysics.ts';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import type { RoadSample, Vec3, VehicleSpec } from '../../src/schemas/index.ts';

const DT = 1 / 120;
const ORIGIN: Vec3 = { x: 0, y: 2840, z: 0 };
const IDLE: VehicleControlInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  horn: false,
  autoShiftAssist: false,
};
const vehicles = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
let havok: ReturnType<typeof HavokPhysics> | undefined;

async function createTestRoad(spec: VehicleSpec, grade: number) {
  havok ??= HavokPhysics({
    wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer,
  });
  const runtime = await havok;
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const plugin = new HavokPlugin(true, runtime);
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const physicsEngine = scene.getPhysicsEngine()!;

  const pitch = Math.atan(grade);
  const right = Vector3.Right();
  const normal = new Vector3(0, Math.cos(pitch), -Math.sin(pitch));
  const tangent = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
  const gradePose = Quaternion.RotationAxis(right, -pitch);
  // A static 2 m thick slab whose top surface passes through the local origin.
  const ground = new TransformNode('vehicle-acceptance-road', scene);
  ground.rotationQuaternion = gradePose;
  ground.position.copyFrom(normal).scaleInPlace(-1);
  ground.computeWorldMatrix(true);
  const groundBody = new PhysicsBody(ground, PhysicsMotionType.STATIC, false, scene);
  const groundShape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(20, 2, 300), scene);
  groundBody.shape = groundShape;

  const env: IWorldEnvironmentQuery = {
    sampleRoad: (p): RoadSample => ({
      segmentId: 'acceptance-road',
      sNorm: 0.5,
      globalDistanceM: p.z / tangent.z,
      worldPos: { x: 0, y: ORIGIN.y + p.z * grade, z: p.z },
      tangent,
      right,
      normal,
      widthM: 8,
      surface: 'gravel',
      cliffSide: 'none',
      isPassingBay: false,
      activeBayId: null,
      slopeRad: pitch,
      gradientPct: grade * 100,
    }),
    getOriginOffset: () => ORIGIN,
    getWaterDepthM: () => 0,
    getWeatherState: () => ({
      weather: 'clear',
      timeOfDayHours: 10,
      timeScaleMultiplier: 1,
      rainIntensity: 0,
      fogDensity: 0,
      visibilityM: 6000,
      surfaceFrictionMultiplier: 1,
      crosswindMps: 0,
    }),
  };

  const chassisNode = new TransformNode('vehicle-acceptance-chassis', scene);
  const vehicle = new HeavyVehiclePhysics(spec, { scene, chassisNode });
  vehicle.placeAlongRoadSample(env.sampleRoad(ORIGIN), ORIGIN);

  function step(seconds: number, input: Partial<VehicleControlInput> = {}) {
    const ticks = Math.round(seconds / DT);
    for (let i = 0; i < ticks; i++) {
      // Discrete actions represent key presses, not held input.
      vehicle.step(DT, { ...IDLE, ...input, actions: i === 0 ? input.actions : undefined }, env);
      scene.onBeforePhysicsObservable.notifyObservers(scene);
      physicsEngine._step(DT);
      scene.onAfterPhysicsObservable.notifyObservers(scene);
    }
  }

  function alongRoadSpeed() {
    const vel = vehicle.getLinearVelocity();
    return vel.y * tangent.y + vel.z * tangent.z;
  }

  function dispose() {
    vehicle.dispose();
    groundBody.dispose();
    groundShape.dispose();
    scene.dispose();
    engine.dispose();
  }

  return { vehicle, step, alongRoadSpeed, dispose };
}

describe.each(vehicles)('$id Havok driving acceptance', (spec) => {
  it('accelerates, rolls the wheels, and stops under service brakes on level gravel', async () => {
    const road = await createTestRoad(spec, 0);
    try {
      road.step(1, { brake: 1 });
      expect(road.vehicle.wheelGrounded.every(Boolean)).toBe(true);

      const start = road.vehicle.getWorldPosition();
      road.step(2.5, { throttle: 1 });
      const drivingSpeed = road.alongRoadSpeed();
      const brakingPosition = road.vehicle.getWorldPosition();
      expect(drivingSpeed).toBeGreaterThan(2);
      expect(brakingPosition.z - start.z).toBeGreaterThan(2);
      expect(road.vehicle.wheelAngles.every((angle) => angle > 1)).toBe(true);

      road.step(2.5, { brake: 1 });
      expect(Math.abs(road.alongRoadSpeed())).toBeLessThan(0.25);
      expect(road.vehicle.getWorldPosition().z).toBeGreaterThan(brakingPosition.z);
      expect(road.vehicle.getTelemetry().gear).toBe(1);
    } finally {
      road.dispose();
    }
  });

  it.each([0.2, -0.2])('rolls in the direction of gravity on grade %s in neutral', async (grade) => {
    const road = await createTestRoad(spec, grade);
    try {
      road.step(1, { brake: 1, actions: ['gear_down'] });
      expect(road.vehicle.getTelemetry().gear).toBe(0);
      expect(road.vehicle.wheelGrounded.some(Boolean)).toBe(true);
      const start = road.vehicle.getWorldPosition();
      const downhillSign = -Math.sign(grade);

      road.step(1.75);
      expect(road.alongRoadSpeed() * downhillSign).toBeGreaterThan(0.5);
      expect((road.vehicle.getWorldPosition().z - start.z) * downhillSign).toBeGreaterThan(0.3);
    } finally {
      road.dispose();
    }
  });

  it('launches uphill in first low range with a loaded vehicle', async () => {
    const road = await createTestRoad(spec, 0.2);
    try {
      const passengers = spec.category === 'bus' ? 20 : 0;
      road.vehicle.setPayload(spec.maxPayloadKg * 0.6, passengers);
      road.step(1, { brake: 1, actions: ['toggle_low_range'] });
      const launchPosition = road.vehicle.getWorldPosition().z;
      road.step(3, { throttle: 1 });
      const climbing = road.vehicle.getTelemetry();
      expect(climbing.gear).toBe(1);
      expect(climbing.powertrain.driveDemand).toBe(1);
      expect(climbing.powertrain.combustionTorqueNm).toBeGreaterThan(spec.torqueNm * 0.45);
      expect(climbing.powertrain.tractiveEngineTorqueNm).toBeGreaterThan(0);
      expect(road.alongRoadSpeed()).toBeGreaterThan(0.45);
      expect(road.vehicle.getWorldPosition().z - launchPosition).toBeGreaterThan(0.6);
    } finally {
      road.dispose();
    }
  });
});
