import '@babylonjs/core/Particles/particleSystemComponent';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import type { HeavyVehiclePhysics } from '../physics/HeavyVehiclePhysics.ts';
import type { VehicleMeshBundle } from '../vehicles/VehicleMeshTypes.ts';
import { fordSurfaceYAt, type FordSurface } from './FordSurface.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';

const MAX_WHEELS = 6;
const MAX_DROPLETS = 96;
const MIN_SPEED_MPS = 0.65;
const MIN_WET_DEPTH_M = 0.025;

function unit(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function fordSprayRate(speedMps: number, depthM: number, slip: number, quality: number): number {
  if (!Number.isFinite(speedMps) || !Number.isFinite(depthM)
      || speedMps <= MIN_SPEED_MPS || depthM <= MIN_WET_DEPTH_M) return 0;
  const speed = unit((speedMps - MIN_SPEED_MPS) / 8);
  const depth = unit((depthM - MIN_WET_DEPTH_M) / 0.22);
  const slip01 = unit(Number.isFinite(slip) ? slip : 0);
  return 36 * Math.sqrt(speed * depth) * (0.75 + 0.25 * slip01)
    * Math.min(1.25, Math.max(0, Number.isFinite(quality) ? quality : 0));
}

export function wetContactSurface(
  ford: FordSurface, grounded: boolean, x: number, bedY: number, z: number,
): number | null {
  if (!grounded) return null;
  const waterY = fordSurfaceYAt(ford, x, z);
  return waterY !== null && waterY - bedY > MIN_WET_DEPTH_M ? waterY : null;
}

interface Emitter {
  position: Vector3;
  dx: number;
  dz: number;
  rate: number;
}

/** One lazy, CPU-pooled particle system for the player, never per axle/NPC. */
export class FordContactSpray {
  private ps: ParticleSystem | null = null;
  private readonly stopListening: () => void;
  private readonly groundPoint = Vector3.Zero();
  private readonly contacts: Emitter[] = Array.from({ length: MAX_WHEELS },
    () => ({ position: new Vector3(), dx: 0, dz: 0, rate: 0 }));
  private live = 0;
  private totalRate = 0;
  private plumeSpeed = 0;

  constructor(
    private readonly scene: Scene,
    private readonly origin: FloatingOriginManager,
    private readonly fords: readonly FordSurface[],
  ) {
    this.stopListening = origin.onShift(delta => {
      if (!this.ps) return;
      // Existing world-relative droplets must travel across the origin shift.
      for (const { position } of this.ps.particles) {
        position.x -= delta.x;
        position.y -= delta.y;
        position.z -= delta.z;
      }
    });
  }

  public update(
    vehicle: VehicleMeshBundle,
    physics: Pick<HeavyVehiclePhysics, 'wheelGrounded' | 'spec' | 'getLinearVelocity' | 'getTelemetry'>,
    quality: number,
  ): void {
    this.quiet();
    if (quality <= 0 || !physics.wheelGrounded.some(Boolean)) return;
    const root = vehicle.chassisRoot;
    const offset = this.origin.getOriginOffset();
    const x = root.position.x + offset.x, z = root.position.z + offset.z;
    const margin = physics.spec.lengthM * 0.6; // Include entry when only the front axle is wet.
    const near = this.fords.find(f => x >= f.minX - margin && x <= f.maxX + margin &&
      z >= f.minZ - margin && z <= f.maxZ + margin);
    if (!near) return;
    // No velocity readback or wheel transforms on the dry/off-ford hot path.
    const velocity = physics.getLinearVelocity();
    const speed = Math.hypot(velocity.x, velocity.z);
    if (!Number.isFinite(speed) || speed <= MIN_SPEED_MPS) return;
    const slip = physics.getTelemetry().slipRatio;
    const world = root.computeWorldMatrix();
    const rightX = world.m[0], rightZ = world.m[2];
    for (let i = 0; i < vehicle.wheels.length && this.live < MAX_WHEELS; i++) {
      if (!physics.wheelGrounded[i]) continue;
      const wheel = vehicle.wheels[i];
      const hub = wheel.steerPivot.position;
      // Use the already animated/raycast-derived suspension. No VFX physics query.
      Vector3.TransformCoordinatesFromFloatsToRef(hub.x, hub.y - wheel.wheelRadiusM, hub.z, world, this.groundPoint);
      const p = this.groundPoint;
      const bedY = p.y + offset.y;
      const waterY = wetContactSurface(near, true, p.x + offset.x, bedY, p.z + offset.z);
      if (waterY === null) continue;
      const rate = fordSprayRate(speed, waterY - bedY, slip, quality);
      if (rate <= 0) continue;
      const side = wheel.side === 'left' ? -1 : 1;
      const c = this.contacts[this.live++];
      c.position.set(p.x + rightX * side * 0.16, waterY - offset.y + 0.018, p.z + rightZ * side * 0.16);
      // Direction follows actual travel, not gear or chassis nose; reverses cleanly.
      c.dx = rightX * side * 1.2 - velocity.x / speed * 0.7;
      c.dz = rightZ * side * 1.2 - velocity.z / speed * 0.7;
      c.rate = rate;
      this.totalRate += rate;
    }
    if (this.live === 0) return;
    this.plumeSpeed = 0.65 + 0.95 * unit(speed / 10);
    if (!this.ps) this.ps = this.createSystem(this.scene);
    this.ps.emitRate = this.totalRate;
  }

  public quiet(): void {
    this.live = this.totalRate = 0;
    if (this.ps) this.ps.emitRate = 0;
  }

  public reset(): void {
    this.quiet();
    this.ps?.reset();
  }

  public dispose(): void {
    this.stopListening();
    this.ps?.dispose();
    this.ps = null;
  }

  private contactFor(id: number): Emitter {
    // Same weighted source for both Babylon spawn callbacks, independent of call order.
    let n = ((Math.imul(id, -1640531527) >>> 0) / 0x100000000) * this.totalRate;
    for (let i = 0; i < this.live; i++) {
      n -= this.contacts[i].rate;
      if (n < 0) return this.contacts[i];
    }
    return this.contacts[Math.max(0, this.live - 1)];
  }

  private createSystem(scene: Scene): ParticleSystem {
    const texture = new DynamicTexture('tex-ford-wheel-droplet', { width: 16, height: 16 }, scene, false);
    const ctx = texture.getContext();
    const gradient = ctx.createRadialGradient(8, 8, 0, 8, 8, 7.5);
    gradient.addColorStop(0, 'rgba(248, 251, 255, 1)');
    gradient.addColorStop(0.38, 'rgba(225, 235, 240, 0.76)');
    gradient.addColorStop(1, 'rgba(201, 217, 227, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 16, 16);
    texture.update(false);

    const ps = new ParticleSystem('ford-wheel-droplets', MAX_DROPLETS, scene);
    ps.particleTexture = texture;
    ps.emitter = Vector3.Zero();
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.applyFog = true;
    ps.minSize = 0.07;
    ps.maxSize = 0.18;
    ps.minLifeTime = 0.14;
    ps.maxLifeTime = 0.34;
    ps.color1 = new Color4(0.73, 0.77, 0.8, 0.5);
    ps.color2 = new Color4(0.88, 0.89, 0.89, 0.35);
    ps.colorDead = new Color4(0.69, 0.73, 0.76, 0);
    ps.minEmitPower = 1;
    ps.maxEmitPower = 1;
    ps.gravity = new Vector3(0, -9.81, 0);
    ps.updateSpeed = 1 / 60;
    ps.emitRate = 0;
    ps.startPositionFunction = (_, position, particle) => position.copyFrom(this.contactFor(particle.id).position);
    ps.startDirectionFunction = (_, direction, particle) => {
      const c = this.contactFor(particle.id);
      direction.set(c.dx * this.plumeSpeed + (Math.random() - 0.5) * 0.9,
        this.plumeSpeed * (0.8 + Math.random() * 0.85),
        c.dz * this.plumeSpeed + (Math.random() - 0.5) * 0.9);
    };
    ps.start();
    return ps;
  }
}
