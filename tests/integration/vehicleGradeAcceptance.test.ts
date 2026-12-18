// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { VehicleAnimationController } from '../../src/vehicles/VehicleAnimationController.ts';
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

async function createTestRoad(spec: VehicleSpec, grade: number, wet = false, withGarudaArt = false) {
  havok ??= HavokPhysics({
    wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer,
  });
  const runtime = await havok;
  const engine = new NullEngine();
  const scene = new Scene(engine);
  if (withGarudaArt) {
    // Skip 2D paint only. The actual meshes, pivots and world matrices are built.
    const noop = () => {};
    const context = new Proxy({
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
      createRadialGradient: () => ({ addColorStop: noop }),
    }, { get: (target, name) => Reflect.get(target, name) ?? noop });
    vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => ({
      width, height, getContext: () => context, toDataURL: () => '',
    }) as unknown as ReturnType<typeof engine.createCanvas>);
  }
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
      weather: wet ? 'rain' : 'clear',
      timeOfDayHours: 10,
      timeScaleMultiplier: 1,
      rainIntensity: wet ? 0.65 : 0,
      fogDensity: 0,
      visibilityM: 6000,
      surfaceFrictionMultiplier: wet ? 0.72 : 1,
      crosswindMps: 0,
    }),
  };

  const bundle = withGarudaArt ? buildGarudaTruckBundle(scene, spec) : undefined;
  const animation = bundle ? new VehicleAnimationController(scene, bundle, spec) : undefined;
  const chassisNode = bundle?.chassisRoot ?? new TransformNode('vehicle-acceptance-chassis', scene);
  const vehicle = new HeavyVehiclePhysics(spec, { scene, chassisNode });
  vehicle.placeAlongRoadSample(env.sampleRoad(ORIGIN), ORIGIN);

  function step(seconds: number, input: Partial<VehicleControlInput> = {}) {
    const ticks = Math.round(seconds / DT);
    for (let i = 0; i < ticks; i++) {
      // Discrete actions represent key presses, not held input.
      const telemetry = vehicle.step(DT, { ...IDLE, ...input, actions: i === 0 ? input.actions : undefined }, env);
      scene.onBeforePhysicsObservable.notifyObservers(scene);
      physicsEngine._step(DT);
      scene.onAfterPhysicsObservable.notifyObservers(scene);
      animation?.update(DT, telemetry, vehicle.wheelAngles, vehicle.suspensionOffsets, [], 'rain', 'chase', 'Low');
    }
  }

  function alongRoadSpeed() {
    const vel = vehicle.getLinearVelocity();
    return vel.y * tangent.y + vel.z * tangent.z;
  }

  function dispose() {
    animation?.dispose();
    vehicle.dispose();
    groundBody.dispose();
    groundShape.dispose();
    scene.dispose();
    engine.dispose();
  }

  return { vehicle, step, alongRoadSpeed, dispose, bundle };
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
      expect(road.vehicle.getTelemetry().gear).toBe(1);
      expect(road.alongRoadSpeed()).toBeGreaterThan(0.45);
      expect(road.vehicle.getWorldPosition().z - launchPosition).toBeGreaterThan(0.6);
    } finally {
      road.dispose();
    }
  });
});


describe('Garuda physical steering on wet gravel', () => {
  const garuda = vehicles.find(spec => spec.id === 'garuda-k650')!;

  it('gives a 9,400 kg Havok chassis its intended physical yaw inertia', async () => {
    const road = await createTestRoad(garuda, 0, true);
    try {
      const body = road.vehicle.physicsBody!;
      const physicalInertia = road.vehicle.getMassPropertiesSnapshot().inertia;
      body.applyAngularImpulse(new Vector3(0, physicalInertia.y * 0.2, 0));
      // A modest allowance covers the compound shape's principal-axis orientation.
      expect(body.getAngularVelocity().y).toBeGreaterThan(0.18);
      expect(body.getAngularVelocity().y).toBeLessThan(0.22);
    } finally {
      road.dispose();
    }
  });

  it.each([-1, 1])('actually rotates chassis and trajectory with held steering %s', async (steer) => {
    const road = await createTestRoad(garuda, 0, true);
    const heading = () => {
      const { x, y, z, w } = road.vehicle.getRotationQuat();
      const forward = Vector3.Forward().rotateByQuaternionToRef(new Quaternion(x, y, z, w), new Vector3());
      return Math.atan2(forward.x, forward.z);
    };
    try {
      road.step(1, { brake: 1 });
      road.step(4.5, { throttle: 0.7, autoShiftAssist: true });
      expect(road.vehicle.wheelGrounded.every(Boolean)).toBe(true);
      expect(road.alongRoadSpeed()).toBeGreaterThan(2.5);
      const before = road.vehicle.getWorldPosition();
      const startHeading = heading();
      road.step(0.55, { throttle: 0.45, steer, autoShiftAssist: true });
      const drift = road.vehicle.getWorldPosition().x - before.x;
      expect(road.vehicle.wheelGrounded.every(Boolean)).toBe(true);
      expect(road.vehicle.getTelemetry().steerAngleRad * steer).toBeGreaterThan(0.25);
      expect((heading() - startHeading) * steer).toBeGreaterThan(0.02);
      expect(drift * steer).toBeGreaterThan(0.04);
    } finally {
      road.dispose();
    }
  });

  it('turns both actual front tyre meshes independently of spin when stopped and moving', async () => {
    const road = await createTestRoad(garuda, 0, true, true);
    try {
      const bundle = road.bundle!;
      const [left, right, ...rear] = bundle.wheels;
      const currentHeading = (wheel: typeof left) => {
        const tyre = wheel.wheelMeshes.find(mesh => mesh.material?.name.endsWith('-tyre'))!;
        expect(tyre.parent).toBe(wheel.wheelSpinPivot);
        expect(wheel.wheelSpinPivot.parent).toBe(wheel.steerPivot);
        expect(wheel.steerPivot.parent).toBe(bundle.chassisRoot);
        expect(tyre.isEnabled() && tyre.isVisible).toBe(true);
        const inv = Matrix.Invert(bundle.chassisRoot.computeWorldMatrix(true));
        const worldAxis = Vector3.TransformNormal(Vector3.Right(), tyre.computeWorldMatrix(true)).normalize();
        const chassisAxis = Vector3.TransformNormal(worldAxis, inv);
        return Math.atan2(-chassisAxis.z, chassisAxis.x);
      };

      road.step(1.2, { brake: 1, steer: -0.75 });
      const stationary = [currentHeading(left), currentHeading(right)];
      expect(road.alongRoadSpeed()).toBeLessThan(0.05);
      expect(stationary[0]).toBeLessThan(stationary[1]);
      expect(stationary[1]).toBeLessThan(-0.25);
      expect(left.isDriven || right.isDriven).toBe(false);

      road.step(0.7);
      const initialSpin = left.wheelSpinPivot.rotation.x;
      road.step(4.5, { throttle: 0.7, autoShiftAssist: true });
      road.step(0.55, { throttle: 0.45, steer: 0.75, autoShiftAssist: true });
      const moving = [currentHeading(left), currentHeading(right)];
      expect(road.alongRoadSpeed()).toBeGreaterThan(2.5);
      expect(moving[0]).toBeGreaterThan(0.2);
      expect(moving[0]).toBeLessThan(moving[1]);
      expect(left.wheelSpinPivot.rotation.x - initialSpin).toBeGreaterThan(2);
      expect(rear.every(wheel => wheel.isDriven && Math.abs(currentHeading(wheel)) < 0.001)).toBe(true);
    } finally {
      road.dispose();
    }
  });
});
