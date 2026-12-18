import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CliffSide, SurfaceType, Vec3 } from '../schemas/index.ts';
import { fbm2D, type MountainHeightField } from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

/**
 * Hero-route roadside detail (Milestone 2 graphical fidelity).
 *
 * Everything here is visual-only thin instancing parented to a terrain chunk:
 * no colliders, no guardrails, no invisible walls. The retaining wall,
 * milestones and signage sit on the INNER (mountain-cut) side of the shelf,
 * beyond the shoulder, exactly where Himalayan BRO-style roads put them; the
 * cliff lip stays completely bare.
 *
 * Draw-call budget: one "masonry" thin-instance mesh per LOD0 chunk carries
 * wall blocks + milestones + sign posts/boards + flag poles (unit box scaled
 * per instance, per-instance color). Prayer-flag quads add one more mesh only
 * in chunks that contain a flag string.
 */

export interface RoadCenterlineSample {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  cliffSide: CliffSide;
  surface: SurfaceType;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  /** Cumulative arc length within this chunk scan (m). */
  arcM: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/**
 * Recover the road centerline inside a chunk by scanning rows across the
 * corridor. The heightfield API only exposes distance-to-edge queries, so we
 * minimise distToRoadEdgeM along each row (coarse + refine). Rows are 6 m
 * apart; ~34 samples/chunk at a cost of roughly 1.1k surface queries, LOD0/1
 * only. Switchback legs far from the corridor spine are missed (the nearest
 * leg wins per row) — uniform prop scatter still covers those areas.
 */
export function scanRoadCenterline(
  heightField: MountainHeightField,
  minX: number,
  minZ: number,
  sizeM: number,
  rowStepM = 6,
): RoadCenterlineSample[] {
  const raw: Array<Omit<RoadCenterlineSample, 'tangentX' | 'tangentZ' | 'rightX' | 'rightZ' | 'arcM'>> = [];
  const rowStep = rowStepM;
  for (let wz = minZ + 3; wz < minZ + sizeM; wz += rowStep) {
    const corridorX = heightField.corridorStateAtZ(wz).x;
    let bestX = corridorX;
    let bestDist = Infinity;
    for (let dx = -84; dx <= 84; dx += 7) {
      const info = heightField.sampleSurfaceInfo(corridorX + dx, wz);
      if (info.distToRoadEdgeM < bestDist) {
        bestDist = info.distToRoadEdgeM;
        bestX = corridorX + dx;
      }
    }
    if (bestDist > 6) continue; // road not in this row / chunk
    for (let dx = -7; dx <= 7; dx += 1.75) {
      const info = heightField.sampleSurfaceInfo(bestX + dx, wz);
      if (info.distToRoadEdgeM < bestDist) {
        bestDist = info.distToRoadEdgeM;
        bestX = bestX + dx;
      }
    }
    if (bestDist > 0.35) continue; // never actually reached the shelf
    if (bestX < minX - 12 || bestX > minX + sizeM + 12) continue;
    const info = heightField.sampleSurfaceInfo(bestX, wz);
    const last = raw[raw.length - 1];
    if (last && Math.hypot(bestX - last.x, wz - last.z) < 4) continue;
    raw.push({
      x: bestX,
      y: info.roadY,
      z: wz,
      // distToRoadEdgeM is negative inside the road; at the centre it is
      // approximately -halfWidth (scan resolution ~1 m, clamped to schema).
      halfWidth: clamp(-bestDist, 1.4, 3.9),
      cliffSide: info.cliffSide,
      surface: info.surface,
    });
  }

  const samples: RoadCenterlineSample[] = [];
  let arc = 0;
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    if (i > 0) arc += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z);
    samples.push({
      ...raw[i],
      tangentX: tx,
      tangentZ: tz,
      // right = up x tangent (left-handed basis, matches RoadGraphSampler)
      rightX: tz,
      rightZ: -tx,
      arcM: arc,
    });
  }
  return samples;
}

/** Inner (mountain-cut) side sign along `right`; 0 when both sides drop. */
export function innerSideSign(cliffSide: CliffSide): number {
  if (cliffSide === 'right') return -1;
  if (cliffSide === 'left') return 1;
  if (cliffSide === 'none') return -1;
  return 0;
}

/**
 * Displaced-icosphere rock geometry: radial noise displacement + strata
 * vertex-color banding, flat shaded. One shared geometry per chunk prop mesh;
 * per-instance non-uniform scale/rotation/tint does the variety work.
 */
export function displacedRockMesh(
  scene: Scene,
  name: string,
  radius: number,
  subdivisions: number,
  seed: number,
): Mesh {
  const mesh = MeshBuilder.CreateIcoSphere(name, { radius, subdivisions }, scene);
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i];
      const y = pos[i + 1];
      const z = pos[i + 2];
      const inv = 1 / Math.max(1e-5, Math.hypot(x, y, z));
      const dx = x * inv;
      const dy = y * inv;
      const dz = z * inv;
      const n =
        fbm2D(dx * 1.9 + seed, dy * 1.6 + dz * 1.4 - seed, 3) * 0.34 +
        fbm2D(dz * 3.4 - seed, dx * 3.1 + seed * 0.7, 2) * 0.16;
      const r = radius * (1 + n);
      pos[i] = dx * r;
      pos[i + 1] = dy * r * 0.84; // settled, slightly squashed boulders
      pos[i + 2] = dz * r;
    }
    mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
  mesh.convertToFlatShadedMesh();
  const flat = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (flat) {
    const colors = new Float32Array((flat.length / 3) * 4);
    for (let v = 0; v < flat.length / 3; v++) {
      const y = flat[v * 3 + 1] / Math.max(0.01, radius);
      const band = Math.sin(y * 5.2 + seed) * 0.5 + 0.5;
      const shade = 0.78 + band * 0.3 + clamp01(y * 0.5 + 0.5) * 0.14;
      colors[v * 4] = shade * (0.98 + band * 0.07);
      colors[v * 4 + 1] = shade * 0.97;
      colors[v * 4 + 2] = shade * (1.03 - band * 0.08);
      colors[v * 4 + 3] = 1;
    }
    mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return mesh;
}

// Prayer-flag material is shared across chunks (double-sided, instance-color
// driven). Cached per scene so chunk disposal never frees it under siblings.
const flagMaterialCache = new WeakMap<Scene, PBRMaterial>();
function flagMaterial(scene: Scene): PBRMaterial {
  let mat = flagMaterialCache.get(scene);
  if (!mat) {
    mat = new PBRMaterial('mat-prayer-flags', scene);
    mat.albedoColor = new Color3(1, 1, 1);
    mat.metallic = 0;
    mat.roughness = 0.92;
    mat.specularIntensity = 0.2;
    mat.backFaceCulling = false;
    flagMaterialCache.set(scene, mat);
  }
  return mat;
}

const FLAG_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [0.16, 0.32, 0.85], // blue
  [0.94, 0.93, 0.88], // white
  [0.82, 0.16, 0.12], // red
  [0.14, 0.55, 0.24], // green
  [0.95, 0.72, 0.1], // yellow
];

export interface RoadsideDetailResult {
  meshes: Mesh[];
  wallSegments: number;
  milestones: number;
  signs: number;
  flagStrings: number;
  flagQuads: number;
  /** Milestone 3 settlement / debris counts (visual only, no colliders). */
  houses: number;
  teaStalls: number;
  chortens: number;
  debrisPiles: number;
}

/**
 * Build retaining wall / milestones / signage / prayer flags for one LOD0
 * chunk from its scanned centerline. All instances are parented to the chunk
 * mesh in chunk-local coordinates (floating-origin safe).
 */
export function buildRoadsideDetail(
  scene: Scene,
  heightField: MountainHeightField,
  materials: ProceduralPBRMaterials,
  samples: readonly RoadCenterlineSample[],
  chunkCenter: Vec3,
  parent: Mesh,
  prefix: string,
  rng: () => number,
): RoadsideDetailResult {
  const result: RoadsideDetailResult = {
    meshes: [],
    wallSegments: 0,
    milestones: 0,
    signs: 0,
    flagStrings: 0,
    flagQuads: 0,
    houses: 0,
    teaStalls: 0,
    chortens: 0,
    debrisPiles: 0,
  };
  if (samples.length < 2) return result;

  const boxMatrices: Matrix[] = [];
  const boxColors: number[] = [];
  const addBox = (
    wx: number,
    wy: number,
    wz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    r: number,
    g: number,
    b: number,
    tilt = 0,
    roll = 0,
  ): void => {
    boxMatrices.push(
      Matrix.Compose(
        new Vector3(sx, sy, sz),
        Quaternion.FromEulerAngles(tilt, yaw, roll),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    boxColors.push(r, g, b, 1);
  };

  // Unit-cylinder instances: firewood logs, prayer wheels, chimney pots.
  // Cone instances: chorten spires. Each list becomes at most one extra
  // thin-instance mesh, and only in chunks that contain a settlement.
  const cylMatrices: Matrix[] = [];
  const cylColors: number[] = [];
  const coneMatrices: Matrix[] = [];
  const coneColors: number[] = [];
  const addCyl = (
    wx: number, wy: number, wz: number,
    diameter: number, height: number,
    tilt: number, yaw: number, roll: number,
    r: number, g: number, b: number,
  ): void => {
    cylMatrices.push(
      Matrix.Compose(
        new Vector3(diameter, height, diameter),
        Quaternion.FromEulerAngles(tilt, yaw, roll),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    cylColors.push(r, g, b, 1);
  };
  const addCone = (
    wx: number, wy: number, wz: number,
    diameter: number, height: number,
    r: number, g: number, b: number,
  ): void => {
    coneMatrices.push(
      Matrix.Compose(
        new Vector3(diameter, height, diameter),
        Quaternion.Identity(),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    coneColors.push(r, g, b, 1);
  };

  // --- Stone retaining wall on the inner cut, following the shelf ---------
  // Interpolated every ~3.1 m between centerline samples. Segments are
  // skipped where the cut does not actually rise (pads, junctions) and in
  // occasional noise gaps so it reads as maintained-but-weathered masonry,
  // not a guardrail. It sits beyond the shoulder (halfWidth + 1.0 m).
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.5 || segLen > 26) continue; // scan discontinuity
    const steps = Math.max(1, Math.round(segLen / 3.1));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const cliffSide = t < 0.5 ? a.cliffSide : b.cliffSide;
      const inner = innerSideSign(cliffSide);
      if (inner === 0) continue;
      const cx = a.x + (b.x - a.x) * t;
      const cz = a.z + (b.z - a.z) * t;
      const cy = a.y + (b.y - a.y) * t;
      const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
      const rightX = a.rightX + (b.rightX - a.rightX) * t;
      const rightZ = a.rightZ + (b.rightZ - a.rightZ) * t;
      const arcHere = a.arcM + segLen * t;
      if (fbm2D(arcHere * 0.016, cx * 0.004, 2) > 0.52) continue; // weathered gap
      const offset = halfWidth + 1.0;
      const wx = cx + rightX * inner * offset;
      const wz = cz + rightZ * inner * offset;
      // Only where the mountain cut genuinely rises behind the shelf.
      const behind = heightField.sampleSurfaceInfo(
        wx + rightX * inner * 0.8,
        wz + rightZ * inner * 0.8,
      );
      if (behind.isRoad || behind.height < cy + 0.12) continue;
      const h = 0.95 + rng() * 0.42;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z) + (rng() - 0.5) * 0.03;
      const tone = 0.82 + rng() * 0.36;
      const warm = rng();
      addBox(
        wx,
        cy + h * 0.5 - 0.44,
        wz,
        0.58,
        h,
        3.28,
        yaw,
        tone * (0.98 + warm * 0.14),
        tone * (0.93 + warm * 0.04),
        tone * (0.86 - warm * 0.08),
        inner * 0.045, // battered back into the cut
      );
      result.wallSegments++;
    }
  }

  // --- Milestones, signage, prayer flags at arc-length intervals ----------
  const flagMatrices: Matrix[] = [];
  const flagColors: number[] = [];
  let nextMilestone = 24;
  let nextSign = 62;
  // ~Half of LOD0 chunks get a string (arc resets per chunk, so gate here
  // rather than spacing globally): flags mark passes/bends, not every bend.
  let nextFlags = rng() < 0.5 ? 150 + rng() * 120 : Number.POSITIVE_INFINITY;
  for (const s of samples) {
    const inner = innerSideSign(s.cliffSide);
    const yawTangent = Math.atan2(s.tangentX, s.tangentZ);

    if (s.arcM >= nextMilestone) {
      nextMilestone += 48;
      if (inner === 0) continue; // A double-drop ridge has no safe inland side.
      const offset = s.halfWidth + 1.75;
      const wx = s.x + s.rightX * inner * offset;
      const wz = s.z + s.rightZ * inner * offset;
      const ground = heightField.sampleSurfaceInfo(wx, wz);
      if (!ground.isRoad && ground.distToRoadEdgeM > 1.1) {
        const baseY = Math.max(ground.height, s.y - 0.35);
        // Whitewashed body + ochre-red cap (classic Himalayan km stone).
        addBox(wx, baseY + 0.4, wz, 0.44, 0.92, 0.44, yawTangent, 2.05, 2.0, 1.9);
        addBox(wx, baseY + 0.93, wz, 0.48, 0.2, 0.48, yawTangent, 1.85, 0.62, 0.3);
        result.milestones++;
      }
    }

    if (s.arcM >= nextSign && inner !== 0) {
      nextSign += 118;
      const offset = s.halfWidth + 2.1;
      const wx = s.x + s.rightX * inner * offset;
      const wz = s.z + s.rightZ * inner * offset;
      const ground = heightField.sampleSurfaceInfo(wx, wz);
      if (!ground.isRoad && ground.distToRoadEdgeM > 1.2) {
        const baseY = Math.max(ground.height, s.y - 0.3);
        // Board faces the road; pale panel + dark stripe suggest painted
        // original signage without any texture/text dependency.
        const faceYaw = Math.atan2(-s.rightX * inner, -s.rightZ * inner);
        addBox(wx, baseY + 1.05, wz, 0.13, 2.3, 0.13, yawTangent, 0.72, 0.48, 0.3);
        addBox(wx, baseY + 1.95, wz, 1.55, 0.88, 0.09, faceYaw, 0.3, 0.85, 0.92);
        const px = wx - s.rightX * inner * 0.07;
        const pz = wz - s.rightZ * inner * 0.07;
        addBox(px, baseY + 2.02, pz, 1.34, 0.52, 0.05, faceYaw, 2.0, 1.96, 1.82);
        addBox(px, baseY + 1.66, pz, 1.34, 0.16, 0.05, faceYaw, 1.9, 0.95, 0.25);
        result.signs++;
      }
    }

    // Prayer-flag string at high/exposed stretches and periodically along
    // the route (passes, bends, shelters). Poles on the inner side only;
    // the string runs parallel to the road, never across the driving line.
    if (s.arcM >= nextFlags && inner !== 0 && result.flagStrings < 1) {
      nextFlags += 380;
      const offset = s.halfWidth + 2.4;
      const ax = s.x + s.rightX * inner * offset - s.tangentX * 5;
      const az = s.z + s.rightZ * inner * offset - s.tangentZ * 5;
      const bx = s.x + s.rightX * inner * offset + s.tangentX * 5;
      const bz = s.z + s.rightZ * inner * offset + s.tangentZ * 5;
      const ga = heightField.sampleSurfaceInfo(ax, az);
      const gb = heightField.sampleSurfaceInfo(bx, bz);
      if (!ga.isRoad && !gb.isRoad) {
        const topA = Math.max(ga.height, s.y - 0.3) + 3.5;
        const topB = Math.max(gb.height, s.y - 0.3) + 3.5;
        addBox(ax, topA - 1.75, az, 0.11, 3.6, 0.11, yawTangent, 0.66, 0.44, 0.28);
        addBox(bx, topB - 1.75, bz, 0.11, 3.6, 0.11, yawTangent, 0.66, 0.44, 0.28);
        const quads = 20;
        for (let q = 0; q < quads; q++) {
          const t = (q + 0.5) / quads;
          const sag = Math.sin(t * Math.PI) * 1.05;
          const fx = ax + (bx - ax) * t;
          const fz = az + (bz - az) * t;
          const fy = topA + (topB - topA) * t - sag - 0.16;
          const slope = Math.cos(t * Math.PI) * 0.32;
          flagMatrices.push(
            Matrix.Compose(
              new Vector3(1, 1, 1),
              Quaternion.FromEulerAngles(slope, yawTangent + Math.PI / 2 + (rng() - 0.5) * 0.35, (rng() - 0.5) * 0.3),
              new Vector3(fx - chunkCenter.x, fy - chunkCenter.y, fz - chunkCenter.z),
            ),
          );
          const c = FLAG_COLORS[q % FLAG_COLORS.length];
          const fade = 0.82 + rng() * 0.3;
          flagColors.push(c[0] * fade, c[1] * fade, c[2] * fade, 1);
          result.flagQuads++;
        }
        result.flagStrings++;
      }
    }
  }

  // --- Settlement cluster: original stone houses, tea stall, chorten ----
  // Inner (mountain) side only, set well back from the shelf on ground that
  // is genuinely near road level, so nothing floats on the cut or crowds
  // the cliff lip. ~40% of LOD0 chunks attempt a cluster; the ground gate
  // rejects most steep shelves, so villages appear at pads/benches only.
  // Local frame per sample: +X = right, +Z = tangent (yaw = yawTangent).
  const localXZ = (
    s: RoadCenterlineSample, cx: number, cz: number, lx: number, lz: number,
  ): [number, number] => [
    cx + s.rightX * lx + s.tangentX * lz,
    cz + s.rightZ * lx + s.tangentZ * lz,
  ];

  if (rng() < 0.42) {
    const startIdx = Math.floor(rng() * samples.length);
    for (let attempt = 0; attempt < samples.length; attempt++) {
      const s = samples[(startIdx + attempt) % samples.length];
      const inner = innerSideSign(s.cliffSide);
      if (inner === 0) continue;
      const offset = s.halfWidth + 10.5;
      const cx = s.x + s.rightX * inner * offset;
      const cz = s.z + s.rightZ * inner * offset;
      const ground = heightField.sampleSurfaceInfo(cx, cz);
      if (ground.isRoad || ground.distToRoadEdgeM < 6.5) continue;
      if (Math.abs(ground.height - s.y) > 3.4) continue;
      const ahead = heightField.sampleSurfaceInfo(
        cx + s.tangentX * 14, cz + s.tangentZ * 14,
      );
      if (ahead.isRoad || Math.abs(ahead.height - ground.height) > 3.2) continue;

      const yaw = Math.atan2(s.tangentX, s.tangentZ);
      const houseCount = 2 + Math.floor(rng() * 3); // 2-4 houses
      let along = 0;
      for (let h = 0; h < houseCount; h++) {
        const depth = 4.6 + rng() * 1.8; // local X extent (toward road)
        const length = 5.6 + rng() * 2.6; // local Z extent (along road)
        const wallH = 2.7 + rng() * 0.9;
        const [hx, hz] = localXZ(s, cx, cz, inner * rng() * 2.4, along);
        const hg = heightField.sampleSurfaceInfo(hx, hz);
        along += length + 2.6 + rng() * 2.2;
        if (hg.isRoad || hg.distToRoadEdgeM < 5.5) continue;
        if (Math.abs(hg.height - s.y) > 4.2) continue;
        const baseY = hg.height - 0.35; // buried plinth, never floating
        const stoneTone = 0.78 + rng() * 0.3;
        const whitewash = rng() < 0.55;
        // Stone lower storey + (often) whitewashed upper band.
        addBox(hx, baseY + wallH * 0.32, hz, depth, wallH * 0.68, length, yaw,
          stoneTone * 1.02, stoneTone * 0.94, stoneTone * 0.84);
        addBox(hx, baseY + wallH * 0.82, hz, depth - 0.12, wallH * 0.38, length - 0.12, yaw,
          whitewash ? 2.0 : stoneTone * 1.05,
          whitewash ? 1.94 : stoneTone * 0.97,
          whitewash ? 1.8 : stoneTone * 0.88);
        // Slate roof: two sloped slabs + ridge cap, eaves overhanging.
        const roofY = baseY + wallH + 0.62;
        const slate = 0.32 + rng() * 0.14;
        for (const sideSign of [-1, 1]) {
          const [rx, rz] = localXZ(s, hx, hz, sideSign * depth * 0.26, 0);
          addBox(rx, roofY, rz, depth * 0.66, 0.14, length + 0.8, yaw,
            slate * 0.92, slate, slate * 1.18, 0, sideSign * 0.58);
        }
        addBox(hx, roofY + depth * 0.17, hz, 0.34, 0.16, length + 0.7, yaw,
          slate * 0.8, slate * 0.88, slate * 1.05);
        // Chimney with a wisp-dark cap.
        const [chx, chz] = localXZ(s, hx, hz, inner * depth * 0.18, length * 0.28);
        addBox(chx, roofY + depth * 0.24, chz, 0.42, 0.95, 0.42, yaw, 0.9, 0.78, 0.68);
        // Door + windows on the road-facing wall; some windows lamplit.
        const faceLx = -inner * (depth * 0.5 + 0.04);
        const [dx, dz] = localXZ(s, hx, hz, faceLx, -length * 0.22);
        addBox(dx, baseY + 1.05, dz, 0.1, 2.0, 0.92, yaw, 0.42, 0.28, 0.18);
        for (const wzOff of [length * 0.08, length * 0.34]) {
          const [wx2, wz2] = localXZ(s, hx, hz, faceLx, wzOff);
          const lit = rng() < 0.4;
          addBox(wx2, baseY + wallH * 0.62, wz2, 0.1, 0.78, 0.86, yaw,
            lit ? 2.3 : 0.14, lit ? 1.55 : 0.2, lit ? 0.62 : 0.3);
          // Painted timber lintel above each window.
          addBox(wx2, baseY + wallH * 0.62 + 0.48, wz2, 0.14, 0.14, 1.04, yaw,
            1.55, 0.52, 0.3);
        }
        // Firewood stack against the gable + a couple of crates.
        for (let log = 0; log < 9; log++) {
          const row = Math.floor(log / 3);
          const [lx2, lz2] = localXZ(
            s, hx, hz, -inner * (depth * 0.5 + 0.42), length * 0.5 - 0.5 + (log % 3) * 0.34,
          );
          addCyl(lx2, baseY + 0.22 + row * 0.3, lz2, 0.27, 1.15,
            Math.PI / 2, yaw, 0, 0.72 + rng() * 0.25, 0.5, 0.34);
        }
        const [crx, crz] = localXZ(s, hx, hz, -inner * (depth * 0.5 + 0.75), -length * 0.42);
        addBox(crx, baseY + 0.34, crz, 0.68, 0.68, 0.68, yaw + 0.2, 1.05, 0.8, 0.52);
        addBox(crx, baseY + 0.98, crz, 0.56, 0.56, 0.56, yaw - 0.15, 0.92, 0.68, 0.44);
        result.houses++;
      }

      // Tea stall nearer the shelf: counter, posts, bright canopy, bench.
      const stallOffset = s.halfWidth + 4.6;
      const stx = s.x + s.rightX * inner * stallOffset - s.tangentX * 6;
      const stz = s.z + s.rightZ * inner * stallOffset - s.tangentZ * 6;
      const sg = heightField.sampleSurfaceInfo(stx, stz);
      if (!sg.isRoad && sg.distToRoadEdgeM > 2.6 && Math.abs(sg.height - s.y) < 2.6) {
        const baseY = Math.max(sg.height, s.y - 0.4) - 0.12;
        addBox(stx, baseY + 0.55, stz, 1.15, 1.1, 3.4, yaw, 0.95, 0.72, 0.48);
        addBox(stx, baseY + 1.14, stz, 1.35, 0.1, 3.6, yaw, 1.25, 0.95, 0.66);
        for (const [px, pz] of [[-0.85, -1.7], [-0.85, 1.7], [0.85, -1.7], [0.85, 1.7]] as const) {
          const [wx2, wz2] = localXZ(s, stx, stz, px, pz);
          addBox(wx2, baseY + 1.3, wz2, 0.12, 2.6, 0.12, yaw, 0.62, 0.44, 0.3);
        }
        const canopyColors: ReadonlyArray<readonly [number, number, number]> = [
          [1.7, 0.42, 0.3], [0.3, 0.85, 0.95], [1.85, 1.25, 0.3],
        ];
        const cc = canopyColors[Math.floor(rng() * canopyColors.length)];
        addBox(stx, baseY + 2.72, stz, 2.5, 0.1, 4.3, yaw, cc[0], cc[1], cc[2], 0, inner * 0.1);
        // Kettle-black drum, crates and a bench facing the road.
        const [drx, drz] = localXZ(s, stx, stz, inner * 1.15, 1.15);
        addCyl(drx, baseY + 0.46, drz, 0.58, 0.92, 0, yaw, 0, 0.3, 0.42, 0.62);
        const [bnx, bnz] = localXZ(s, stx, stz, -inner * 1.5, 0.2);
        addBox(bnx, baseY + 0.46, bnz, 0.42, 0.12, 2.6, yaw, 0.85, 0.62, 0.4);
        addBox(bnx, baseY + 0.2, bnz, 0.36, 0.4, 2.2, yaw, 0.6, 0.44, 0.3);
        // Hand-painted board on the counter front.
        const [sbx, sbz] = localXZ(s, stx, stz, -inner * 0.62, 0);
        addBox(sbx, baseY + 0.72, sbz, 0.07, 0.62, 2.5, yaw, 2.0, 1.9, 1.7);
        addBox(sbx - s.rightX * inner * 0.05, baseY + 0.86, sbz - s.rightZ * inner * 0.05,
          0.05, 0.2, 2.2, yaw, 1.8, 0.5, 0.28);
        result.teaStalls++;
      }

      // Chorten + prayer-wheel row at the cluster edge (original forms).
      const [ctx2, ctz2] = localXZ(s, cx, cz, inner * 1.5, along + 3.2);
      const cg = heightField.sampleSurfaceInfo(ctx2, ctz2);
      if (!cg.isRoad && cg.distToRoadEdgeM > 5 && Math.abs(cg.height - s.y) < 4) {
        const baseY = cg.height - 0.25;
        let tierY = baseY;
        const tiers: Array<[number, number]> = [[2.5, 0.8], [1.95, 0.75], [1.45, 0.7], [1.0, 0.62]];
        for (const [w, h] of tiers) {
          addBox(ctx2, tierY + h * 0.5, ctz2, w, h, w, yaw, 2.02, 1.97, 1.86);
          tierY += h;
        }
        addBox(ctx2, tierY + 0.14, ctz2, 0.78, 0.28, 0.78, yaw, 1.75, 0.48, 0.3); // red band
        addCone(ctx2, tierY + 0.85, ctz2, 0.72, 1.15, 1.9, 1.45, 0.55); // gilded spire
        // Prayer wheels in a timber frame beside the chorten.
        for (let wheel = 0; wheel < 5; wheel++) {
          const [wx2, wz2] = localXZ(s, ctx2, ctz2, -inner * 2.3, -1.5 + wheel * 0.75);
          const wg = heightField.sampleSurfaceInfo(wx2, wz2);
          const wy = Math.max(wg.height, baseY) + 0.78;
          addCyl(wx2, wy, wz2, 0.46, 0.82, 0, yaw, 0, 1.65, 1.05, 0.42); // copper drum
          addBox(wx2, wy + 0.52, wz2, 0.62, 0.1, 0.62, yaw, 0.5, 0.34, 0.22);
          addBox(wx2, wy - 0.55, wz2, 0.14, 0.5, 0.14, yaw, 0.55, 0.4, 0.28);
        }
        result.chortens++;
      }
      break; // one settlement attempt per chunk
    }
  }

  // --- Landslide debris fan on the inner shoulder ------------------------
  // Scree slab + scattered blocks spilling from the cut toward (never onto)
  // the driving line: nearest block stays beyond halfWidth + 0.55 m.
  if (rng() < 0.5 && samples.length > 4) {
    const s = samples[Math.floor(rng() * samples.length)];
    const inner = innerSideSign(s.cliffSide);
    if (inner !== 0) {
      const yaw = Math.atan2(s.tangentX, s.tangentZ);
      const slabOffset = s.halfWidth + 2.3;
      const sx2 = s.x + s.rightX * inner * slabOffset;
      const sz2 = s.z + s.rightZ * inner * slabOffset;
      const sg = heightField.sampleSurfaceInfo(sx2, sz2);
      if (!sg.isRoad) {
        const baseY = Math.max(sg.height, s.y - 0.3);
        addBox(sx2, baseY + 0.16, sz2, 3.6, 0.5, 7.5, yaw + (rng() - 0.5) * 0.2,
          0.82, 0.76, 0.68, (rng() - 0.5) * 0.12, inner * 0.16);
        for (let i = 0; i < 16; i++) {
          const off = s.halfWidth + 0.6 + Math.pow(rng(), 1.4) * 3.4;
          const alongOff = (rng() - 0.5) * 8.5;
          const bx = s.x + s.rightX * inner * off + s.tangentX * alongOff;
          const bz = s.z + s.rightZ * inner * off + s.tangentZ * alongOff;
          const bg = heightField.sampleSurfaceInfo(bx, bz);
          if (bg.isRoad || bg.distToRoadEdgeM < 0.45) continue;
          const size = 0.22 + Math.pow(rng(), 1.5) * 0.85;
          const tone = 0.7 + rng() * 0.45;
          addBox(bx, Math.max(bg.height, s.y - 0.25) + size * 0.28, bz,
            size * (0.8 + rng() * 0.6), size * 0.75, size,
            rng() * Math.PI, tone, tone * 0.95, tone * 0.88,
            (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7);
        }
        // Two larger fallen blocks against the cut.
        for (let i = 0; i < 2; i++) {
          const off = s.halfWidth + 2.6 + rng() * 1.4;
          const alongOff = (rng() - 0.5) * 6;
          const bx = s.x + s.rightX * inner * off + s.tangentX * alongOff;
          const bz = s.z + s.rightZ * inner * off + s.tangentZ * alongOff;
          const bg = heightField.sampleSurfaceInfo(bx, bz);
          if (bg.isRoad) continue;
          const size = 1.1 + rng() * 0.9;
          addBox(bx, Math.max(bg.height, s.y - 0.2) + size * 0.3, bz,
            size, size * 0.82, size * 1.15, rng() * Math.PI,
            0.86, 0.82, 0.76, (rng() - 0.5) * 0.4, (rng() - 0.5) * 0.4);
        }
        // Closure signage: striped A-board on the inner shoulder warning
        // of the debris ahead (visual only, never blocks the shelf).
        const signAlong = -7.5;
        const signOff = s.halfWidth + 1.35;
        const signX = s.x + s.rightX * inner * signOff + s.tangentX * signAlong;
        const signZ = s.z + s.rightZ * inner * signOff + s.tangentZ * signAlong;
        const signGround = heightField.sampleSurfaceInfo(signX, signZ);
        if (!signGround.isRoad && signGround.distToRoadEdgeM > 0.7) {
          const signBaseY = Math.max(signGround.height, s.y - 0.3);
          const faceYaw = Math.atan2(-s.tangentX, -s.tangentZ);
          addBox(signX, signBaseY + 0.62, signZ, 1.5, 1.05, 0.09, faceYaw,
            2.0, 1.95, 1.85, 0.16);
          for (let stripe = 0; stripe < 3; stripe++) {
            const stripeX = signX - s.tangentX * 0.08 + s.rightX * (stripe - 1) * 0.42;
            const stripeZ = signZ - s.tangentZ * 0.08 + s.rightZ * (stripe - 1) * 0.42;
            addBox(stripeX, signBaseY + 0.62, stripeZ, 0.3, 0.92, 0.06, faceYaw,
              1.9, 0.42, 0.26, 0.16, 0.5);
          }
          for (const legSide of [-0.6, 0.6]) {
            const legX = signX + s.rightX * legSide;
            const legZ = signZ + s.rightZ * legSide;
            addBox(legX, signBaseY + 0.32, legZ, 0.1, 0.85, 0.1, yaw, 0.55, 0.4, 0.28, -0.35);
          }
        }
        result.debrisPiles++;
      }
    }
  }

  if (boxMatrices.length > 0) {
    const masonry = MeshBuilder.CreateBox(`${prefix}_roadside_masonry`, { size: 1 }, scene);
    masonry.material = materials.boulderMaterial;
    for (const m of boxMatrices) masonry.thinInstanceAdd(m);
    masonry.thinInstanceSetBuffer('color', new Float32Array(boxColors), 4);
    masonry.parent = parent;
    masonry.isPickable = false;
    masonry.receiveShadows = true;
    masonry.metadata = { castShadow: true, heroRouteDetail: 'masonry' };
    masonry.thinInstanceRefreshBoundingInfo();
    result.meshes.push(masonry);
  }

  if (flagMatrices.length > 0) {
    const flags = MeshBuilder.CreatePlane(
      `${prefix}_prayer_flags`,
      { width: 0.38, height: 0.3, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    flags.material = flagMaterial(scene);
    for (const m of flagMatrices) flags.thinInstanceAdd(m);
    flags.thinInstanceSetBuffer('color', new Float32Array(flagColors), 4);
    flags.parent = parent;
    flags.isPickable = false;
    flags.receiveShadows = false;
    flags.metadata = { castShadow: false, heroRouteDetail: 'prayerFlags' };
    flags.thinInstanceRefreshBoundingInfo();
    result.meshes.push(flags);
  }

  if (cylMatrices.length > 0) {
    const cyls = MeshBuilder.CreateCylinder(
      `${prefix}_settlement_cylinders`,
      { height: 1, diameter: 1, tessellation: 9 },
      scene,
    );
    cyls.material = materials.boulderMaterial;
    for (const m of cylMatrices) cyls.thinInstanceAdd(m);
    cyls.thinInstanceSetBuffer('color', new Float32Array(cylColors), 4);
    cyls.parent = parent;
    cyls.isPickable = false;
    cyls.receiveShadows = true;
    cyls.metadata = { castShadow: true, heroRouteDetail: 'settlementCylinders' };
    cyls.thinInstanceRefreshBoundingInfo();
    result.meshes.push(cyls);
  }

  if (coneMatrices.length > 0) {
    const cones = MeshBuilder.CreateCylinder(
      `${prefix}_chorten_spires`,
      { height: 1, diameterTop: 0.04, diameterBottom: 1, tessellation: 9 },
      scene,
    );
    cones.material = materials.boulderMaterial;
    for (const m of coneMatrices) cones.thinInstanceAdd(m);
    cones.thinInstanceSetBuffer('color', new Float32Array(coneColors), 4);
    cones.parent = parent;
    cones.isPickable = false;
    cones.receiveShadows = true;
    cones.metadata = { castShadow: true, heroRouteDetail: 'chortenSpires' };
    cones.thinInstanceRefreshBoundingInfo();
    result.meshes.push(cones);
  }

  return result;
}

/**
 * Water-crossing dressing: foam streaks across the ford + margin rocks.
 * Two thin-instance meshes per ford chunk (foam quads, rocks), grounded at
 * the water surface; rocks sit at the margins, never in the driving line.
 */
export function buildWaterCrossingDetail(
  scene: Scene,
  materials: ProceduralPBRMaterials,
  ford: {
    centerWorldPos: Vec3;
    tangent: Vec3;
    right: Vec3;
    widthM: number;
    lengthM: number;
    waterSurfaceY: number;
  },
  chunkCenter: Vec3,
  parent: Mesh,
  prefix: string,
  rng: () => number,
): Mesh[] {
  const meshes: Mesh[] = [];
  const yaw = Math.atan2(ford.tangent.x, ford.tangent.z);
  const cx = ford.centerWorldPos.x;
  const cz = ford.centerWorldPos.z;
  const wy = ford.waterSurfaceY;

  // Foam: broken white streaks where the current hits the shelf edges.
  const foamMatrices: Matrix[] = [];
  const foamColors: number[] = [];
  const streaks = 26;
  for (let i = 0; i < streaks; i++) {
    const along = (rng() - 0.5) * ford.lengthM * 0.92;
    const lat = (rng() - 0.5) * ford.widthM * 1.15;
    const fx = cx + ford.tangent.x * along + ford.right.x * lat;
    const fz = cz + ford.tangent.z * along + ford.right.z * lat;
    const len = 0.7 + rng() * 1.9;
    foamMatrices.push(
      Matrix.Compose(
        new Vector3(ford.widthM * (0.16 + rng() * 0.3), len, 1),
        Quaternion.FromEulerAngles(Math.PI / 2, yaw + (rng() - 0.5) * 0.5, 0),
        new Vector3(fx - chunkCenter.x, wy + 0.045 - chunkCenter.y, fz - chunkCenter.z),
      ),
    );
    const bright = 1.7 + rng() * 0.7;
    foamColors.push(bright * 0.92, bright * 0.98, bright, 1);
  }
  // Bank foam lines along both margins.
  for (const sideSign of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const along = -ford.lengthM * 0.45 + (i / 6) * ford.lengthM * 0.9;
      const lat = sideSign * ford.widthM * (0.58 + rng() * 0.12);
      const fx = cx + ford.tangent.x * along + ford.right.x * lat;
      const fz = cz + ford.tangent.z * along + ford.right.z * lat;
      foamMatrices.push(
        Matrix.Compose(
          new Vector3(0.5 + rng() * 0.5, ford.lengthM * 0.16, 1),
          Quaternion.FromEulerAngles(Math.PI / 2, yaw, 0),
          new Vector3(fx - chunkCenter.x, wy + 0.04 - chunkCenter.y, fz - chunkCenter.z),
        ),
      );
      foamColors.push(1.85, 1.95, 2.0, 1);
    }
  }
  const foam = MeshBuilder.CreatePlane(
    `${prefix}_ford_foam`,
    { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  foam.material = flagMaterial(scene);
  for (const m of foamMatrices) foam.thinInstanceAdd(m);
  foam.thinInstanceSetBuffer('color', new Float32Array(foamColors), 4);
  foam.parent = parent;
  foam.isPickable = false;
  foam.receiveShadows = false;
  foam.metadata = { castShadow: false, heroRouteDetail: 'fordFoam' };
  foam.thinInstanceRefreshBoundingInfo();
  meshes.push(foam);

  // Margin rocks breaking the surface, wet-dark at the waterline.
  const rockMatrices: Matrix[] = [];
  const rockColors: number[] = [];
  for (let i = 0; i < 18; i++) {
    const sideSign = rng() < 0.5 ? -1 : 1;
    const along = (rng() - 0.5) * ford.lengthM * 1.05;
    const lat = sideSign * ford.widthM * (0.52 + rng() * 0.38);
    const rx = cx + ford.tangent.x * along + ford.right.x * lat;
    const rz = cz + ford.tangent.z * along + ford.right.z * lat;
    const scale = 0.3 + Math.pow(rng(), 1.4) * 0.85;
    rockMatrices.push(
      Matrix.Compose(
        new Vector3(scale * (0.8 + rng() * 0.5), scale * 0.72, scale * (0.8 + rng() * 0.5)),
        Quaternion.FromEulerAngles(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6),
        new Vector3(rx - chunkCenter.x, wy + scale * 0.18 - chunkCenter.y, rz - chunkCenter.z),
      ),
    );
    const tone = 0.55 + rng() * 0.4;
    rockColors.push(tone * 0.92, tone * 0.97, tone * 1.02, 1);
  }
  const rocks = displacedRockMesh(scene, `${prefix}_ford_rocks`, 1, 1, rng() * 40);
  rocks.material = materials.wetRockMaterial;
  for (const m of rockMatrices) rocks.thinInstanceAdd(m);
  rocks.thinInstanceSetBuffer('color', new Float32Array(rockColors), 4);
  rocks.parent = parent;
  rocks.isPickable = false;
  rocks.receiveShadows = true;
  rocks.metadata = { castShadow: true, heroRouteDetail: 'fordRocks' };
  rocks.thinInstanceRefreshBoundingInfo();
  meshes.push(rocks);
  return meshes;
}

/**
 * Layered pine canopy: 5 drooping branch shelves with angular noise,
 * asymmetric crown lean, and vertex-color depth (dark interior, sunlit
 * yellow-green tips). One shared geometry per chunk; instance color/scale
 * does variety. Local origin at canopy base centre, height ~6.6 m.
 */
export function pineCanopyMesh(scene: Scene, name: string, seed: number): Mesh {
  const height = 6.6;
  const canopy = MeshBuilder.CreateCylinder(
    name,
    { height, diameterTop: 0.07, diameterBottom: 3.55, tessellation: 11, subdivisions: 10 },
    scene,
  );
  const pos = canopy.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const t = clamp01((pos[i + 1] + height / 2) / height);
      const ang = Math.atan2(pos[i + 2], pos[i]);
      const tierPhase = (t * 5) % 1;
      // Shelf profile: flare at tier base, tuck under at tier top, droop.
      const tier = 1.22 - 0.42 * tierPhase;
      const jitter =
        1 + fbm2D(Math.cos(ang) * 2.1 + seed, t * 5.2 + Math.sin(ang) * 2.1, 3) * 0.21;
      const radial = Math.hypot(pos[i], pos[i + 2]);
      pos[i] *= tier * jitter;
      pos[i + 2] *= tier * jitter;
      // Drooping branch tips + slight crown lean/asymmetry.
      pos[i + 1] -= radial * radial * 0.055 * (1 - t * 0.6);
      pos[i] += t * t * 0.38;
      pos[i + 2] += t * t * 0.16;
    }
    canopy.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
  canopy.convertToFlatShadedMesh();
  const flat = canopy.getVerticesData(VertexBuffer.PositionKind);
  if (flat) {
    const colors = new Float32Array((flat.length / 3) * 4);
    for (let v = 0; v < flat.length / 3; v++) {
      const x = flat[v * 3];
      const y = flat[v * 3 + 1];
      const z = flat[v * 3 + 2];
      const t = clamp01((y + height / 2) / height);
      const tierPhase = (t * 5) % 1;
      const patch = fbm2D(x * 0.9 + seed * 2, z * 0.9 + y * 0.7, 2);
      // Dark shaded interior low in each tier, lit tips at tier edges/top.
      let shade = (0.34 + 0.78 * t) * (0.78 + 0.4 * tierPhase) * (0.88 + patch * 0.28);
      shade = clamp(shade, 0.2, 1.35);
      const sunTip = clamp01(tierPhase * 0.7 + t * 0.45 - 0.35);
      colors[v * 4] = shade * (0.92 + sunTip * 0.38);
      colors[v * 4 + 1] = shade * (1.0 + sunTip * 0.14);
      colors[v * 4 + 2] = shade * (0.88 - sunTip * 0.16);
      colors[v * 4 + 3] = 1;
    }
    canopy.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return canopy;
}

/** Pine trunk with root flare, slight bend and bark-band vertex colors. */
export function pineTrunkMesh(scene: Scene, name: string, seed: number): Mesh {
  const height = 3.1;
  const trunk = MeshBuilder.CreateCylinder(
    name,
    { height, diameterTop: 0.17, diameterBottom: 0.46, tessellation: 7, subdivisions: 3 },
    scene,
  );
  const pos = trunk.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const t = clamp01((pos[i + 1] + height / 2) / height);
      const flare = 1 + Math.pow(1 - t, 3) * 0.85; // root flare at base
      const ang = Math.atan2(pos[i + 2], pos[i]);
      const bark = 1 + fbm2D(Math.cos(ang) * 2.6 + seed, t * 3.2, 2) * 0.13;
      pos[i] = pos[i] * flare * bark + t * t * 0.3;
      pos[i + 2] = pos[i + 2] * flare * bark + t * t * 0.12;
    }
    trunk.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
  trunk.convertToFlatShadedMesh();
  const flat = trunk.getVerticesData(VertexBuffer.PositionKind);
  if (flat) {
    const colors = new Float32Array((flat.length / 3) * 4);
    for (let v = 0; v < flat.length / 3; v++) {
      const x = flat[v * 3];
      const y = flat[v * 3 + 1];
      const z = flat[v * 3 + 2];
      const ang = Math.atan2(z, x);
      const band = 0.78 + 0.34 * (Math.sin(ang * 7 + seed) * 0.5 + 0.5);
      const moss = clamp01(0.5 - (y + height / 2) / height) * 0.5;
      colors[v * 4] = band * (1 - moss * 0.25);
      colors[v * 4 + 1] = band * (0.92 + moss * 0.3);
      colors[v * 4 + 2] = band * (0.86 - moss * 0.1);
      colors[v * 4 + 3] = 1;
    }
    trunk.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return trunk;
}

/**
 * Alpine shrub: lobed displaced blob recoloured as foliage (dark base,
 * lit crown, dry patches) instead of rock strata.
 */
export function shrubMesh(scene: Scene, name: string, seed: number): Mesh {
  const shrub = displacedRockMesh(scene, name, 0.84, 1, seed);
  const pos = shrub.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const lobe = 1 + fbm2D(pos[i] * 2.4 + seed, pos[i + 2] * 2.4 - seed, 2) * 0.24;
      pos[i] *= lobe;
      pos[i + 2] *= lobe;
      pos[i + 1] = pos[i + 1] * 0.82 + 0.1;
    }
    shrub.updateVerticesData(VertexBuffer.PositionKind, pos);
    const colors = new Float32Array((pos.length / 3) * 4);
    for (let v = 0; v < pos.length / 3; v++) {
      const y = pos[v * 3 + 1];
      const t = clamp01(y / 0.85 + 0.5);
      const dry = clamp01(fbm2D(pos[v * 3] * 3 + seed, pos[v * 3 + 2] * 3, 2) * 1.4 + 0.25);
      const shade = 0.36 + t * 0.85;
      colors[v * 4] = shade * (0.88 + dry * 0.42);
      colors[v * 4 + 1] = shade * (1.02 + dry * 0.08);
      colors[v * 4 + 2] = shade * (0.84 - dry * 0.24);
      colors[v * 4 + 3] = 1;
    }
    shrub.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return shrub;
}

/**
 * Grass tuft: 4 crossed tapered blade cards with outward bend and
 * dark-base/straw-tip vertex colors. Reads as blades up close for
 * 24 triangles; requires a double-sided material (shrubMaterial is).
 * Local origin at ground, height ~0.62 m.
 */
export function grassTuftMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cards = 4;
  const rows = 3;
  const height = 0.62;
  for (let card = 0; card < cards; card++) {
    const ang = (card / cards) * Math.PI + seed * 0.37;
    const dirX = Math.cos(ang);
    const dirZ = Math.sin(ang);
    const bend = 0.1 + ((card * 29 + Math.floor(seed * 10)) % 10) * 0.012;
    const base = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const halfW = 0.3 * (1 - t * 0.82) * (1 - t * t * 0.25);
      const y = t * height;
      const lean = bend * t * t;
      for (const sideSign of [-1, 1]) {
        positions.push(
          dirX * sideSign * halfW + dirZ * lean,
          y,
          dirZ * sideSign * halfW - dirX * lean,
        );
        normals.push(0, 1, 0); // soft sky-lit cards, no harsh facets
        const shade = 0.42 + t * 0.85;
        colors.push(shade * (0.94 + t * 0.4), shade, shade * (0.82 - t * 0.14), 1);
        uvs.push(sideSign * 0.5 + 0.5, t);
      }
    }
    for (let row = 0; row < rows; row++) {
      const a = base + row * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}

interface ShadowCasterSink {
  addShadowCaster?: (mesh: Mesh, includeDescendants?: boolean) => unknown;
  removeShadowCaster?: (mesh: Mesh, includeDescendants?: boolean) => unknown;
}

/**
 * Register prop meshes as shadow casters on whatever shadow generators the
 * scene lights currently own (preset-gated upstream: no generator / shadows
 * disabled => no-op). Returns an unregister function for chunk disposal.
 * Note: if the graphics preset recreates the generator later, SkyAndDayNight
 * only re-registers casters it knows about, so chunk props need the parent
 * wiring (metadata.castShadow) to survive preset switches.
 */
export function registerPropShadowCasters(scene: Scene, meshes: readonly Mesh[]): () => void {
  const casters = meshes.filter(
    (m) => (m.metadata as { castShadow?: boolean } | null)?.castShadow === true,
  );
  if (casters.length === 0 || !scene.shadowsEnabled) return () => undefined;
  const sinks = new Set<ShadowCasterSink>();
  for (const light of scene.lights) {
    const gen = light.getShadowGenerator() as ShadowCasterSink | null;
    if (gen) sinks.add(gen);
    const gens = light.getShadowGenerators();
    if (gens) {
      for (const g of gens.values()) {
        if (g) sinks.add(g as ShadowCasterSink);
      }
    }
  }
  for (const sink of sinks) {
    for (const mesh of casters) sink.addShadowCaster?.(mesh, false);
  }
  return () => {
    for (const sink of sinks) {
      for (const mesh of casters) sink.removeShadowCaster?.(mesh, false);
    }
  };
}
