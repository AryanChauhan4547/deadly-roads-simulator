import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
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
  ): void => {
    boxMatrices.push(
      Matrix.Compose(
        new Vector3(sx, sy, sz),
        Quaternion.FromEulerAngles(tilt, yaw, 0),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    boxColors.push(r, g, b, 1);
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
      // The scanned center can be asymmetric next to a natural widening.
      // Check the masonry footprint itself, not only the slope behind it.
      const tangentX = (b.x - a.x) / segLen;
      const tangentZ = (b.z - a.z) / segLen;
      const crossesRoad = [-1.64, 0, 1.64].some(along => {
        const footprint = heightField.sampleSurfaceInfo(wx + tangentX * along, wz + tangentZ * along);
        return footprint.isRoad || footprint.distToRoadEdgeM < 0.45;
      });
      if (crossesRoad) continue;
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

  return result;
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
