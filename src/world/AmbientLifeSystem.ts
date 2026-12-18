import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { RoadCenterlineSample } from './HeroRouteDetail.ts';

/**
 * Ambient life + photo-mode vista helpers (Milestone 3, AAA component pass).
 *
 * AmbientBirds: one thin-instanced mesh of simple two-triangle birds
 * circling valley thermals with flap-by-roll. One draw call, no colliders.
 * Coordinates are LOCAL scene coordinates; call shiftBy(delta) on rebase
 * (local positions move by -delta), update(dt, centerLocal) per frame.
 *
 * pickVistaPoints: derives photo-mode viewpoints from road centerline
 * samples (cliff exposure + altitude + spacing), world coordinates, so the
 * coordinator/UI can offer "vista" camera stops without hardcoding spots.
 */

export interface AmbientBirdsOptions {
  /** Bird count cap. Default 26. */
  count?: number;
}

interface Bird {
  radius: number;
  height: number;
  speed: number;
  phase: number;
  flapRate: number;
  scale: number;
  centerOffsetX: number;
  centerOffsetZ: number;
}

export class AmbientBirds {
  private readonly mesh: Mesh;
  private readonly material: PBRMaterial;
  private readonly birds: Bird[] = [];
  private time = 0;
  private disposed = false;

  constructor(scene: Scene, options: AmbientBirdsOptions = {}) {
    const count = Math.max(4, Math.min(64, Math.floor(options.count ?? 26)));
    // Two swept wing triangles + body sliver, dark silhouette material.
    const positions = [
      0, 0, 0.55, -0.16, 0, -0.3, 0.16, 0, -0.3, // body
      0, 0, 0.18, -1.25, 0.22, -0.42, -0.14, 0, -0.34, // left wing
      0, 0, 0.18, 0.14, 0, -0.34, 1.25, 0.22, -0.42, // right wing
    ];
    const normals = new Array(positions.length).fill(0);
    for (let i = 0; i < normals.length; i += 3) normals[i + 1] = 1;
    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.normals = normals;
    vertexData.indices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    this.mesh = new Mesh('ambient-birds', scene);
    vertexData.applyToMesh(this.mesh, false);
    this.material = new PBRMaterial('mat-ambient-birds', scene);
    this.material.albedoColor = new Color3(0.09, 0.1, 0.13);
    this.material.metallic = 0;
    this.material.roughness = 0.9;
    this.material.backFaceCulling = false;
    this.mesh.material = this.material;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.metadata = { castShadow: false, heroRouteDetail: 'ambientBirds' };

    let s = 0x51ab3;
    const rand = (): number => {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return ((s >>> 0) % 100000) / 100000;
    };
    for (let i = 0; i < count; i++) {
      // Two thermal groups: one over the gorge side, one over the massif.
      const group = i % 2 === 0 ? 1 : -1;
      this.birds.push({
        radius: 55 + rand() * 130,
        height: 42 + rand() * 85,
        speed: (0.05 + rand() * 0.055) * (rand() < 0.5 ? 1 : -1),
        phase: rand() * Math.PI * 2,
        flapRate: 5.5 + rand() * 3.5,
        scale: 0.85 + rand() * 0.9,
        centerOffsetX: group * (90 + rand() * 70),
        centerOffsetZ: (rand() - 0.5) * 220,
      });
      this.mesh.thinInstanceAdd(Matrix.Identity());
    }
    this.mesh.thinInstanceRefreshBoundingInfo();
  }

  /** centerLocal: player/vehicle LOCAL position the thermals anchor to. */
  public update(dt: number, centerLocal: { x: number; y: number; z: number }): void {
    if (this.disposed) return;
    this.time += Math.max(0, Math.min(0.1, dt));
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const ang = b.phase + this.time * b.speed;
      const cx = centerLocal.x + b.centerOffsetX;
      const cz = centerLocal.z + b.centerOffsetZ;
      const x = cx + Math.cos(ang) * b.radius;
      const z = cz + Math.sin(ang) * b.radius;
      const y = centerLocal.y + b.height + Math.sin(this.time * 0.35 + b.phase * 3) * 6;
      // Heading tangent to the circle; bank into the turn; flap via roll
      // oscillation + slight pitch bob (wings are rigid, silhouette sells it).
      const dirSign = b.speed >= 0 ? 1 : -1;
      const heading = Math.atan2(-Math.sin(ang) * dirSign, Math.cos(ang) * dirSign);
      const flap = Math.sin(this.time * b.flapRate + b.phase * 7) * 0.38;
      const bank = dirSign * 0.32 + flap;
      this.mesh.thinInstanceSetMatrixAt(
        i,
        Matrix.Compose(
          new Vector3(b.scale, b.scale, b.scale),
          Quaternion.FromEulerAngles(flap * 0.25, heading, bank),
          new Vector3(x, y, z),
        ),
      );
    }
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  /** Floating-origin rebase: thermals re-anchor to the player each frame,
   *  so only the clock phase matters; provided for API symmetry. */
  public shiftBy(_delta: { x: number; y: number; z: number }): void {
    // No stored local positions: update() re-anchors around centerLocal.
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose(false, false);
    this.material.dispose(false, false);
  }
}

export interface VistaPoint {
  /** World coordinates of the viewpoint (road shelf, eye height added). */
  worldPos: { x: number; y: number; z: number };
  /** Suggested look direction (toward cliff/valley side), radians yaw. */
  lookYawRad: number;
  /** 0..1 scenic score (cliff exposure + altitude). */
  score: number;
}

/**
 * Pick spaced photo-mode vista points from centerline samples (world
 * coords). Prefers cliff-exposed, high samples; enforces min spacing.
 */
export function pickVistaPoints(
  samples: readonly RoadCenterlineSample[],
  count = 5,
  minSpacingM = 420,
): VistaPoint[] {
  const scored = samples
    .map((s) => ({
      s,
      score:
        (s.cliffSide === 'both' ? 1 : s.cliffSide === 'none' ? 0.15 : 0.75) +
        Math.min(0.45, Math.max(0, (s.y - 3000) / 900)),
    }))
    .sort((a, b) => b.score - a.score);
  const picked: VistaPoint[] = [];
  for (const { s, score } of scored) {
    if (picked.length >= count) break;
    if (
      picked.some(
        (p) => Math.hypot(p.worldPos.x - s.x, p.worldPos.z - s.z) < minSpacingM,
      )
    ) {
      continue;
    }
    // Look toward the cliff side (valley), or along-road when enclosed.
    const cliffSign = s.cliffSide === 'right' ? 1 : s.cliffSide === 'left' ? -1 : 0;
    const lookX = cliffSign === 0 ? s.tangentX : s.rightX * cliffSign;
    const lookZ = cliffSign === 0 ? s.tangentZ : s.rightZ * cliffSign;
    picked.push({
      worldPos: { x: s.x, y: s.y + 2.2, z: s.z },
      lookYawRad: Math.atan2(lookX, lookZ),
      score: Math.min(1, score),
    });
  }
  return picked;
}
