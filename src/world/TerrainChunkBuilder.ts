import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeMesh } from '@babylonjs/core/Physics/v2/physicsShape';
import type { Scene } from '@babylonjs/core/scene';
import type { TerrainChunkSpec, Vec3 } from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import {
  fbm2D,
  valueNoise2D,
  type MountainHeightField,
  type WaterCrossingSpec,
  type WaterQueryResult,
} from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';
import { compactedWheelPath } from './RoadSurfaceWear.ts';
import { buildOpeningPineCanopy, useOpeningPineCanopy } from './OpeningPineCanopy.ts';
import {
  buildRoadsideDetail,
  displacedRockMesh,
  innerSideSign,
  registerPropShadowCasters,
  scanRoadCenterline,
  type RoadCenterlineSample,
} from './HeroRouteDetail.ts';

export const CHUNK_SIZE_M = 256;

export interface BuiltTerrainChunk {
  spec: TerrainChunkSpec;
  worldCenter: Vec3;
  mesh: Mesh;
  physicsBody: PhysicsBody | null;
  physicsShape: PhysicsShapeMesh | null;
  childMeshes: Mesh[];
  vertexCount: number;
  unregisterOrigin: (() => void) | null;
  dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seededRandom(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

export function chunkIdFor(gridX: number, gridZ: number): string {
  return `chunk_x${gridX}_z${gridZ}`;
}

/**
 * Builds 256x256 m Himalayan terrain chunks at LOD 0/1/2 with carved single-lane road shelves,
 * sheer cliff dropoffs (strictly ZERO guardrails/barriers), Havok PhysicsShapeMesh colliders
 * at lodLevel=0, animated ford surfaces following the grade and streambed, and ThinInstance foliage/boulders.
 */
export class TerrainChunkBuilder {
  private readonly scene: Scene;
  private readonly heightField: MountainHeightField;
  private readonly materials: ProceduralPBRMaterials;
  private readonly originManager: FloatingOriginManager;

  constructor(
    scene: Scene,
    heightField: MountainHeightField,
    materials: ProceduralPBRMaterials,
    originManager: FloatingOriginManager,
  ) {
    this.scene = scene;
    this.heightField = heightField;
    this.materials = materials;
    this.originManager = originManager;
  }

  public getWaterCrossingDepth(worldPos: Vec3): WaterQueryResult {
    return this.heightField.getWaterCrossingAt(worldPos);
  }

  public buildChunk(
    gridX: number,
    gridZ: number,
    lodLevel: 0 | 1 | 2,
    vegetationDensity = 0.85,
  ): BuiltTerrainChunk {
    const sizeM = CHUNK_SIZE_M;
    const minX = gridX * sizeM;
    const maxX = minX + sizeM;
    const minZ = gridZ * sizeM;
    const maxZ = minZ + sizeM;
    const centerX = minX + sizeM * 0.5;
    const centerZ = minZ + sizeM * 0.5;
    const centerBaseY = this.heightField.corridorStateAtZ(centerZ).y;

    const worldCenter: Vec3 = { x: centerX, y: centerBaseY, z: centerZ };
    const chunkId = chunkIdFor(gridX, gridZ);

    const subdivisions = lodLevel === 0 ? 48 : lodLevel === 1 ? 24 : 12;
    const stride = subdivisions + 1;
    const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
    const edges: number[] = [], indices: number[] = [];
    let minY = Infinity;
    let maxY = -Infinity;
    const roadFrame = lodLevel === 0 ? { lateralM: 0 } : undefined;
    const vertex = (wx: number, wz: number) => {
        const vIdx = edges.length;
        const info = this.heightField.sampleSurfaceInfo(wx, wz, roadFrame);
        const wy = info.height;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        edges.push(info.distToRoadEdgeM);
        positions[vIdx * 3] = wx - worldCenter.x;
        positions[vIdx * 3 + 1] = wy - worldCenter.y;
        positions[vIdx * 3 + 2] = wz - worldCenter.z;

        // ~3.5 m texture repeat (gravel tex uScale 18): fine aggregate
        // instead of 8 m leopard-spot pebble patches. V follows altitude so
        // cliff faces don't stretch the detail vertically.
        uvs[vIdx * 2] = wx / 64;
        uvs[vIdx * 2 + 1] = (wz + wy * 0.5) / 64;

        // Vertex-color geology. Terrain vertices sit ~5.3 m apart (finer only
        // near the road), so every color feature here is >= ~45 m wavelength:
        // the old 2.5 m speckle aliased into leopard spots across whole
        // mountainsides. Fine detail belongs to the PBR texture (now ~3.5 m
        // repeat via the UV scale above), identity/contrast to these colors:
        // warm pale road vs cool dark cliff vs green valley floor.
        const macro = fbm2D(wx * 0.006, wz * 0.006, 2); // ~160 m landform patches
        const meso = fbm2D(wx * 0.021 + 7.3, wz * 0.021 - 2.1, 2); // ~48 m
        const moisture = fbm2D(wx * 0.009 - 4.2, wz * 0.009 + 9.1, 2);
        let r = 0.34;
        let g = 0.33;
        let b = 0.32;
        const innerSide = wy > info.roadY + 0.15;

        let compacted = 0;
        if (info.isRoad || info.distToRoadEdgeM < 0.9) {
          // distToRoadEdgeM is negative inside the road: depth from the edge.
          const depthFromEdge = clamp(-info.distToRoadEdgeM, 0, 2.6);
          // Only the refined near mesh resolves tyre-scale bands. Anchor
          // them to the travel line: an inland flare must not pull the
          // tracks apart. Do not paint ruts on the ford bed or cut face.
          const wheelSurface = roadFrame && info.isRoad && (info.surface === 'gravel' || info.surface === 'mud');
          if (wheelSurface && depthFromEdge > 0) {
            const patch = valueNoise2D(wx * 0.081 + 3.9, wz * 0.102 - 7.4);
            compacted = compactedWheelPath(roadFrame.lateralM, depthFromEdge, meso, patch);
          }
          const rutBand = wheelSurface ? compacted : info.isRoad
            ? Math.exp(-Math.pow((depthFromEdge - 0.85) / 0.32, 2)) : 0;
          // Dark compacted edge band + pale loose crown: this contrast pair
          // is what makes the shelf read as a road against the cliff.
          const edgeBand = info.isRoad ? Math.exp(-Math.pow(depthFromEdge / 0.3, 2)) : 0;
          const crown = info.isRoad ? clamp01((depthFromEdge - 1.25) / 0.8) : 0;
          const shoulderFade = info.isRoad ? 1 : clamp01(1 - info.distToRoadEdgeM / 0.9);

          if (info.surface === 'mud') {
            r = 0.31 + meso * 0.025;
            g = 0.22 + meso * 0.02;
            b = 0.15 + meso * 0.012;
            const rutDark = 1 - rutBand * 0.42; // wet, churned wheel lines
            r *= rutDark;
            g *= rutDark;
            b *= 1 - rutBand * 0.34;
          } else if (info.surface === 'water_crossing') {
            r = 0.25 + meso * 0.02;
            g = 0.3 + meso * 0.02;
            b = 0.33 + meso * 0.02;
          } else if (info.surface === 'tarmac') {
            r = 0.24 + meso * 0.015;
            g = 0.24 + meso * 0.015;
            b = 0.25 + meso * 0.015;
            const edgeLine = Math.exp(-Math.pow((depthFromEdge - 0.38) / 0.13, 2));
            r += edgeLine * 0.3; // worn painted edge line
            g += edgeLine * 0.29;
            b += edgeLine * 0.24;
          } else if (info.surface === 'rock') {
            r = 0.48 + meso * 0.03;
            g = 0.45 + meso * 0.03;
            b = 0.4 + meso * 0.025;
            const rutDark = 1 - rutBand * 0.18;
            r *= rutDark;
            g *= rutDark;
            b *= rutDark;
          } else {
            // gravel: warm pale dust crown, darker compacted wheel lines
            r = 0.57 + meso * 0.035 + macro * 0.02;
            g = 0.49 + meso * 0.03 + macro * 0.015;
            b = 0.38 + meso * 0.022;
            const rutDark = 1 - rutBand * 0.26;
            r *= rutDark;
            g *= rutDark * 0.99;
            b *= 1 - rutBand * 0.19;
          }
          const edgeDark = 1 - edgeBand * 0.34;
          r *= edgeDark;
          g *= edgeDark;
          b *= 1 - edgeBand * 0.28;
          const crownPale = 1 + crown * 0.09;
          r *= crownPale;
          g *= crownPale;
          b *= 1 + crown * 0.05;

          if (!info.isRoad) {
            // Shoulder apron: pale gravel outside, dark damp ditch line on
            // the inner (cut) side where drainage actually runs.
            const apronR = innerSide ? 0.3 : 0.5;
            const apronG = innerSide ? 0.28 : 0.46;
            const apronB = innerSide ? 0.22 : 0.39;
            r = lerp(apronR + meso * 0.02, r, shoulderFade);
            g = lerp(apronG + meso * 0.02, g, shoulderFade);
            b = lerp(apronB + meso * 0.015, b, shoulderFade);
          }
        } else {
          const hDx = this.heightField.sampleGroundHeight(wx + 3, wz) - wy;
          const hDz = this.heightField.sampleGroundHeight(wx, wz + 3) - wy;
          const slope = Math.hypot(hDx, hDz) / 3;
          const relY = wy - this.heightField.corridorStateAtZ(wz).y;

          // Sedimentary strata: altitude bands warped by landform noise,
          // with occasional rust-ochre beds. Steep faces are darker/fresher
          // and cool-toned; moderate slopes carry pale scree/talus.
          const band = Math.sin(wy * 0.075 + macro * 3.4 + meso * 0.9) * 0.5 + 0.5;
          const rust = Math.pow(Math.max(0, Math.sin(wy * 0.021 + macro * 2.2)), 6);
          const steep = clamp01((slope - 0.72) / 0.95);
          const scree = clamp01(1 - Math.abs(slope - 0.55) / 0.48);
          // Vertical gully streaks down steep faces (noise stretched in Y).
          const gully = clamp01((-fbm2D((wx + wz) * 0.016, wy * 0.0035, 2) - 0.06) * 1.9);
          const rockLum =
            0.345 + meso * 0.038 + macro * 0.032 - steep * 0.075 + scree * 0.085;
          r = rockLum * (0.95 + band * 0.17 + rust * 0.38);
          g = rockLum * (0.96 + band * 0.05 + rust * 0.08);
          b = rockLum * (1.04 - band * 0.1 - rust * 0.22);
          const gullyDark = 1 - gully * steep * 0.38;
          r *= gullyDark;
          g *= gullyDark;
          b *= 1 - gully * steep * 0.3;

          // Alpine grass / dry scrub on gentler ground, patchy by moisture,
          // yellowing and thinning toward the snowline.
          const altitudeFade = clamp01(1 - (wy - 3260) / 300);
          const grassMask =
            clamp01(1 - slope / 0.62) *
            altitudeFade *
            clamp01(moisture * 1.7 + 0.62) *
            clamp01(info.distToRoadEdgeM / 3.5);
          if (grassMask > 0.01) {
            const dry = clamp01((wy - 3060) / 340) * 0.65 + clamp01(meso * 1.4 + 0.2) * 0.35;
            r = lerp(r, lerp(0.2, 0.42, dry), grassMask * 0.88);
            g = lerp(g, lerp(0.34, 0.39, dry), grassMask * 0.88);
            b = lerp(b, lerp(0.16, 0.22, dry), grassMask * 0.88);
          }
          // Olive scrub clinging to moderate slopes below the grass line.
          const scrubMask =
            clamp01(1 - Math.abs(slope - 0.72) / 0.52) *
            altitudeFade *
            clamp01(moisture * 1.5 + 0.35) *
            clamp01(info.distToRoadEdgeM / 4);
          if (scrubMask > 0.01) {
            r = lerp(r, 0.29, scrubMask * 0.5);
            g = lerp(g, 0.34, scrubMask * 0.5);
            b = lerp(b, 0.19, scrubMask * 0.5);
          }

          // Valley floor far below the shelf: deep forest-green tint, then
          // pale riverine gravel with teal wet patches at the gorge bottom.
          if (relY < -110 && slope < 0.85) {
            const forest = clamp01((-relY - 110) / 130) * clamp01(moisture * 1.6 + 0.7);
            r = lerp(r, 0.15, forest * 0.72);
            g = lerp(g, 0.27, forest * 0.72);
            b = lerp(b, 0.16, forest * 0.72);
          }
          if (relY < -245 && slope < 0.5) {
            const river = clamp01((-relY - 245) / 70);
            const wet = clamp01(moisture * 2.2 - 0.15);
            r = lerp(r, lerp(0.52, 0.3, wet), river * 0.8);
            g = lerp(g, lerp(0.5, 0.43, wet), river * 0.8);
            b = lerp(b, lerp(0.44, 0.41, wet), river * 0.8);
          }

          // Road-edge definition beyond the shoulder: dark drainage ditch
          // on the inner cut, pale scree lip on the cliff side.
          if (info.distToRoadEdgeM < 3.6) {
            if (innerSide) {
              const ditch =
                Math.exp(-Math.pow((info.distToRoadEdgeM - 1.25) / 0.55, 2)) * 0.75;
              r = lerp(r, 0.23, ditch);
              g = lerp(g, 0.22, ditch);
              b = lerp(b, 0.16, ditch);
            } else {
              const lip = clamp01(1 - (info.distToRoadEdgeM - 0.9) / 2.2) * 0.55;
              r = lerp(r, 0.52, lip);
              g = lerp(g, 0.48, lip);
              b = lerp(b, 0.41, lip);
            }
          }

          // Patchy snowline with soft transition; north-facing slopes
          // (rising toward +Z, face turned from the sun) hold snow lower.
          const northFacing = clamp01(hDz / 3);
          const snowline = 3430 + macro * 95 - northFacing * 65;
          const snowMask =
            clamp01((wy - snowline) / 175) * clamp01(1.3 - slope * 0.88);
          if (snowMask > 0.01) {
            const fresh = clamp01(snowMask * 1.7 - 0.4);
            r = lerp(r, lerp(0.6, 0.89, fresh), snowMask * 0.9);
            g = lerp(g, lerp(0.68, 0.91, fresh), snowMask * 0.9);
            b = lerp(b, lerp(0.84, 0.96, fresh), snowMask * 0.9);
          }
        }

        colors[vIdx * 4] = clamp01(r);
        colors[vIdx * 4 + 1] = clamp01(g);
        colors[vIdx * 4 + 2] = clamp01(b);
        // Opaque terrain: A is material data, NOT opacity. Keep the ford's
        // independently blended water vertices on their existing path.
        colors[vIdx * 4 + 3] = compacted;
        if (info.isRoad) {
          // Warm boost compensates texture x vertex-color double darkening on
          // the driving surface. Slightly reduced from 1.65/1.46/1.24 so the
          // pale gravel crown doesn't clip under ACES tone mapping.
          const tint = 1 + 0.05 * fbm2D(wx * 0.35, wz * 0.35, 2);
          colors[vIdx * 4] *= 1.5 * tint;
          colors[vIdx * 4 + 1] *= 1.36 * tint;
          colors[vIdx * 4 + 2] *= 1.18 * tint;
        }
        return vIdx;
    };
    for (let row = 0; row <= subdivisions; row++) {
      for (let col = 0; col <= subdivisions; col++) {
        vertex(minX + col * sizeM / subdivisions, minZ + row * sizeM / subdivisions);
      }
    }

    // Both triangles sharing an edge apply the same split criterion, including
    // across active chunk boundaries. Havok consumes this exact triangulation.
    const midpoints = new Map<number, number>();
    const refine = (a: number, b: number, c: number): void => {
      if (lodLevel === 0) {
        let longest = 0.49, start = -1;
        const corners = [a,b,c];
        for (let i = 0; i < 3; i++) {
          const u = corners[i], v = corners[(i+1)%3];
          const d2 = (positions[u*3]-positions[v*3])**2
            + (positions[u*3+2]-positions[v*3+2])**2;
          if (d2 > longest && Math.min(edges[u],edges[v]) < Math.sqrt(d2) + 0.5) {
            longest = d2;
            start = i;
          }
        }
        if (start >= 0) {
          const u = corners[start], v = corners[(start+1)%3], w = corners[(start+2)%3];
          const key = Math.min(u,v) * 2**26 + Math.max(u,v);
          let m = midpoints.get(key);
          if (m === undefined) {
            m = vertex(centerX + (positions[u*3]+positions[v*3])/2,
              centerZ + (positions[u*3+2]+positions[v*3+2])/2);
            midpoints.set(key,m);
          }
          refine(u,m,w);
          refine(m,v,w);
          return;
        }
      }
      indices.push(a,b,c);
    };
    for (let row = 0; row < subdivisions; row++) {
      for (let col = 0; col < subdivisions; col++) {
        const tl = row * stride + col;
        refine(tl+1,tl+stride+1,tl+stride);
        refine(tl,tl+1,tl+stride);
      }
    }
    const vertexCount = edges.length;
    const normals = new Float32Array(vertexCount * 3);
    VertexData.ComputeNormals(positions, indices, normals);

    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.indices = indices;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.colors = colors;

    const mesh = new Mesh(`${chunkId}_lod${lodLevel}`, this.scene);
    vertexData.applyToMesh(mesh, false);
    mesh.hasVertexAlpha = false;
    mesh.material = this.materials.terrainMaterial;
    mesh.receiveShadows = true;
    mesh.isPickable = lodLevel === 0;

    const localPos = this.originManager.worldToLocal(worldCenter);
    mesh.position.set(localPos.x, localPos.y, localPos.z);
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.computeWorldMatrix(true);

    // Attach Havok PhysicsShapeMesh + static PhysicsBody for active lodLevel = 0 chunks
    let physicsShape: PhysicsShapeMesh | null = null;
    let physicsBody: PhysicsBody | null = null;
    if (lodLevel === 0 && this.scene.getPhysicsEngine()) {
      physicsShape = new PhysicsShapeMesh(mesh, this.scene);
      physicsShape.material = { friction: 0.82, restitution: 0.04 };
      physicsBody = new PhysicsBody(mesh, PhysicsMotionType.STATIC, false, this.scene);
      physicsBody.shape = physicsShape;
      physicsBody.disablePreStep = true;
    }

    const childMeshes: Mesh[] = [];

    // Spawn animated water-crossing ford meshes inside this chunk
    if (lodLevel <= 1) {
      for (const ford of this.heightField.getWaterCrossings()) {
        const fx = ford.centerWorldPos.x;
        const fz = ford.centerWorldPos.z;
        if (fx >= minX && fx < maxX && fz >= minZ && fz < maxZ) {
          const fordMesh = this.buildWaterFordMesh(ford, worldCenter, mesh, chunkId);
          childMeshes.push(fordMesh);
        }
      }
    }

    // Hero-route detail: road-biased thin-instance vegetation/boulders plus
    // (LOD0 only) retaining wall, milestones, signage and prayer flags.
    // LOD2 vista chunks stay bare terrain; detail is a near-field feature.
    let unregisterShadowCasters: () => void = () => undefined;
    if (lodLevel <= 1 && vegetationDensity > 0.01) {
      const centerline = scanRoadCenterline(
        this.heightField,
        minX,
        minZ,
        sizeM,
        lodLevel === 0 ? 6 : 12,
      );
      const propMeshes = this.buildThinInstancedProps(
        gridX,
        gridZ,
        minX,
        minZ,
        sizeM,
        worldCenter,
        mesh,
        lodLevel as 0 | 1,
        vegetationDensity,
        centerline,
      );
      childMeshes.push(...propMeshes);
      if (lodLevel === 0) {
        const detailRng = seededRandom(((gridX * 2654435761) ^ (gridZ * 40503) ^ 0x27d4eb2d) | 0);
        const roadside = buildRoadsideDetail(
          this.scene,
          this.heightField,
          this.materials,
          centerline,
          worldCenter,
          mesh,
          chunkId,
          detailRng,
        );
        childMeshes.push(...roadside.meshes);
        unregisterShadowCasters = registerPropShadowCasters(this.scene, childMeshes);
      }
    }

    const unregisterOrigin = this.originManager.registerStaticChunk(mesh, physicsBody);

    const spec: TerrainChunkSpec = {
      chunkId,
      gridX,
      gridZ,
      sizeM,
      lodLevel,
      boundsMin: { x: minX, y: minY, z: minZ },
      boundsMax: { x: maxX, y: maxY, z: maxZ },
    };

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      unregisterShadowCasters();
      unregisterOrigin();
      for (const child of childMeshes) {
        child.dispose(false, false);
      }
      physicsBody?.dispose();
      physicsShape?.dispose();
      mesh.dispose(false, false);
    };

    return {
      spec,
      worldCenter,
      mesh,
      physicsBody,
      physicsShape,
      childMeshes,
      vertexCount,
      unregisterOrigin,
      dispose,
    };
  }

  private buildWaterFordMesh(
    ford: WaterCrossingSpec,
    chunkCenter: Vec3,
    parent: Mesh,
    chunkId: string,
  ): Mesh {
    const fordMesh = new Mesh(`${chunkId}_${ford.id}`, this.scene);
    const data = new VertexData();
    data.positions = ford.surface.vertices.flatMap((p) => [
      p.x - chunkCenter.x, p.y - chunkCenter.y, p.z - chunkCenter.z,
    ]);
    data.indices = ford.surface.indices;
    data.uvs = ford.surface.uvs;
    // Shallow water reveals the textured streambed; deeper water has stronger
    // absorption. Vertex colours are baked once when this chunk streams in.
    data.colors = ford.surface.vertices.flatMap((p, i) => {
      const depth = Math.max(0, p.y - this.heightField.sampleGroundHeight(p.x, p.z));
      const opacity = 1 - Math.exp(-4 * depth);
      return [1 - 0.21 * opacity, 1 - 0.08 * opacity, 1, opacity * ford.surface.bankFade[i]];
    });
    fordMesh.useVertexColors = true;
    fordMesh.hasVertexAlpha = true;
    const normals: number[] = [];
    VertexData.ComputeNormals(data.positions, data.indices, normals);
    data.normals = normals;
    data.applyToMesh(fordMesh);
    fordMesh.parent = parent;
    fordMesh.material = this.materials.waterCrossingMaterial;
    fordMesh.isPickable = false;
    fordMesh.receiveShadows = true;
    return fordMesh;
  }

  private buildThinInstancedProps(
    gridX: number,
    gridZ: number,
    minX: number,
    minZ: number,
    sizeM: number,
    chunkCenter: Vec3,
    parent: Mesh,
    lodLevel: 0 | 1,
    vegetationDensity: number,
    centerline: readonly RoadCenterlineSample[],
  ): Mesh[] {
    const created: Mesh[] = [];
    const seed = ((gridX * 73856093) ^ (gridZ * 19349663) ^ 0x5f3759df) | 0;
    const rng = seededRandom(seed);
    const density = clamp(vegetationDensity, 0.1, 1.4);
    const near = lodLevel === 0;

    // Instance budgets per chunk at density 1.0 (preset vegetationDensity
    // scales them: Low 0.25 … Ultra 1.2). All thin-instanced: 5 draw calls
    // at LOD0 (trunk/canopy/shrub/tuft/boulder), 4 at LOD1 (no tufts).
    const maxTrees = Math.round((near ? 125 : 55) * density);
    const maxShrubs = Math.round((near ? 135 : 45) * density);
    const maxTufts = near ? Math.round(260 * density) : 0;
    const maxBoulders = Math.round((near ? 80 : 32) * density);

    const slopeAt = (wx: number, wz: number, h: number): number => {
      const hDx = this.heightField.sampleGroundHeight(wx + 2, wz) - h;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 2) - h;
      return Math.hypot(hDx, hDz) / 2;
    };
    const inChunk = (wx: number, wz: number): boolean =>
      wx >= minX + 2 && wx < minX + sizeM - 2 && wz >= minZ + 2 && wz < minZ + sizeM - 2;

    /**
     * Road-biased proposal: pick a centerline sample, offset laterally.
     * The old uniform scatter put ~zero vegetation where the driver looks —
     * the shelf walls are too steep for its slope gate and the road band is
     * a sliver of a 256 m chunk. Himalayan pines/shrubs do grow from steep
     * cut pockets, so road-biased plants tolerate slope ~1.7 with the base
     * buried deeper as slope rises.
     */
    const proposeNearRoad = (
      minEdgeM: number,
      maxEdgeM: number,
      innerBias: number,
    ): { wx: number; wz: number } | null => {
      if (centerline.length === 0) return null;
      const s = centerline[Math.floor(rng() * centerline.length)];
      const inner = innerSideSign(s.cliffSide);
      const side =
        inner === 0 ? (rng() < 0.5 ? -1 : 1) : rng() < innerBias ? inner : -inner;
      const edge = minEdgeM + Math.pow(rng(), 1.5) * (maxEdgeM - minEdgeM);
      const along = (rng() - 0.5) * 13;
      return {
        wx: s.x + s.rightX * side * (s.halfWidth + edge) + s.tangentX * along,
        wz: s.z + s.rightZ * side * (s.halfWidth + edge) + s.tangentZ * along,
      };
    };
    const proposeUniform = (): { wx: number; wz: number } => ({
      wx: minX + 3 + rng() * (sizeM - 6),
      wz: minZ + 3 + rng() * (sizeM - 6),
    });

    // --- Mountain pines: clustered, elevation/slope/moisture gated --------
    const treeMatrices: Matrix[] = [];
    const treeColors: number[] = [];
    const treeSpots: Array<{ wx: number; wz: number }> = [];
    for (let i = 0; i < maxTrees * 4 && treeMatrices.length < maxTrees; i++) {
      let p: { wx: number; wz: number } | null;
      const roll = rng();
      if (roll < 0.34 && treeSpots.length > 0) {
        // Cluster offspring around an established tree (natural groves).
        const c = treeSpots[Math.floor(rng() * treeSpots.length)];
        const ang = rng() * Math.PI * 2;
        const rad = 3 + rng() * 8;
        p = { wx: c.wx + Math.cos(ang) * rad, wz: c.wz + Math.sin(ang) * rad };
      } else if (roll < 0.82) {
        p = proposeNearRoad(4.5, 58, 0.62);
      } else {
        p = proposeUniform();
      }
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 4.0 || info.height > 3520) continue;
      // Treeline thinning + moisture patchiness (dry spurs stay bare).
      if (info.height > 3320 && rng() > clamp01(1 - (info.height - 3320) / 210)) continue;
      if (fbm2D(p.wx * 0.009 - 4.2, p.wz * 0.009 + 9.1, 2) < -0.42 && rng() < 0.75) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 1.05) continue;
      const scale = (0.68 + Math.pow(rng(), 1.3) * 1.3) * (slope > 1.1 ? 0.78 : 1);
      const yaw = rng() * Math.PI * 2;
      const lean = (rng() - 0.5) * 0.07;
      treeMatrices.push(
        Matrix.Compose(
          new Vector3(scale, scale * (0.88 + rng() * 0.38), scale),
          Quaternion.FromEulerAngles(lean, yaw, (rng() - 0.5) * 0.07),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.18 - slope * 0.6,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      treeSpots.push(p);
      if (rng() < 0.035) {
        treeColors.push(1.55, 1.42, 1.25, 1); // dead standing pine, bleached
      } else {
        const tone = 0.68 + rng() * 0.58;
        const yellow = rng();
        treeColors.push(
          tone * (0.8 + yellow * 0.38),
          tone * (0.95 + yellow * 0.15),
          tone * (0.96 - yellow * 0.32),
          1,
        );
      }
    }

    // --- Alpine shrubs: dense in cut pockets and along the ditch line -----
    const shrubMatrices: Matrix[] = [];
    const shrubColors: number[] = [];
    for (let i = 0; i < maxShrubs * 4 && shrubMatrices.length < maxShrubs; i++) {
      const p = rng() < 0.72 ? proposeNearRoad(2.0, 24, 0.66) : proposeUniform();
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 1.9 || info.height > 3580) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 1.15) continue;
      const sx = 0.34 + rng() * 0.62;
      shrubMatrices.push(
        Matrix.Compose(
          new Vector3(sx, sx * (0.72 + rng() * 0.5), sx * (0.82 + rng() * 0.36)),
          Quaternion.FromEulerAngles((rng() - 0.5) * 0.2, rng() * Math.PI * 2, 0),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y - 0.08 - slope * 0.22,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      const tone = 0.42 + rng() * 0.42;
      const dry = rng();
      shrubColors.push(
        tone * (0.78 + dry * 0.34),
        tone * (0.96 + dry * 0.1),
        tone * (0.84 - dry * 0.28),
        1,
      );
    }

    // --- Dry grass tufts hugging the road edge (LOD0 only) ----------------
    const tuftMatrices: Matrix[] = [];
    const tuftColors: number[] = [];
    for (let i = 0; i < maxTufts * 3 && tuftMatrices.length < maxTufts; i++) {
      const p = rng() < 0.82 ? proposeNearRoad(1.25, 13, 0.64) : proposeUniform();
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      if (info.isRoad || info.distToRoadEdgeM < 1.15 || info.height > 3600) continue;
      const slope = slopeAt(p.wx, p.wz, info.height);
      if (slope > 0.9) continue;
      const s = 0.32 + rng() * 0.5;
      tuftMatrices.push(
        Matrix.Compose(
          new Vector3(s, s * (0.75 + rng() * 0.7), s),
          Quaternion.FromEulerAngles((rng() - 0.5) * 0.24, rng() * Math.PI * 2, (rng() - 0.5) * 0.24),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y + 0.16 - slope * 0.14,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      // Straw-dry on exposed spurs, greener in damp hollows.
      const damp = clamp01(fbm2D(p.wx * 0.009 - 4.2, p.wz * 0.009 + 9.1, 2) * 1.6 + 0.45);
      const tone = 0.42 + rng() * 0.34;
      tuftColors.push(
        tone * lerp(2.0, 0.95, damp),
        tone * lerp(1.62, 1.25, damp),
        tone * lerp(0.72, 0.8, damp),
        1,
      );
    }

    // --- Boulders: talus at the cut base, debris near edge, big erratics --
    const boulderMatrices: Matrix[] = [];
    const boulderColors: number[] = [];
    const talusCenters: Array<{ wx: number; wz: number }> = [];
    for (let i = 0; i < maxBoulders * 4 && boulderMatrices.length < maxBoulders; i++) {
      const roll = rng();
      let p: { wx: number; wz: number } | null;
      let scale: number;
      if (roll < 0.46) {
        p = proposeNearRoad(2.4, 17, 0.58); // talus apron / fallen debris
        scale = 0.28 + Math.pow(rng(), 1.6) * 1.35;
      } else if (roll < 0.72 && talusCenters.length > 0) {
        const c = talusCenters[Math.floor(rng() * talusCenters.length)];
        p = { wx: c.wx + (rng() - 0.5) * 17, wz: c.wz + (rng() - 0.5) * 17 };
        scale = 0.4 + rng() * 1.5;
      } else {
        p = proposeUniform();
        scale = 0.7 + Math.pow(rng(), 1.4) * 2.5;
        if (p && rng() < 0.5) talusCenters.push(p);
      }
      if (!p || !inChunk(p.wx, p.wz)) continue;
      const info = this.heightField.sampleSurfaceInfo(p.wx, p.wz);
      // Never encroach on the driving shelf: clearance scales with size.
      if (info.isRoad || info.distToRoadEdgeM < 1.15 + scale * 0.85) continue;
      const bSlope = slopeAt(p.wx, p.wz, info.height);
      if (bSlope > 2.4) continue;
      boulderMatrices.push(
        Matrix.Compose(
          new Vector3(
            scale * (0.78 + rng() * 0.55),
            scale * (0.62 + rng() * 0.5),
            scale * (0.78 + rng() * 0.55),
          ),
          Quaternion.FromEulerAngles(rng() * 0.7, rng() * Math.PI * 2, rng() * 0.7),
          new Vector3(
            p.wx - chunkCenter.x,
            info.height - chunkCenter.y + scale * 0.12 - bSlope * scale * 0.5,
            p.wz - chunkCenter.z,
          ),
        ),
      );
      const tone = 0.74 + rng() * 0.48;
      const warm = rng();
      boulderColors.push(
        tone * (0.93 + warm * 0.16),
        tone * (0.95 + warm * 0.04),
        tone * (1.03 - warm * 0.15),
        1,
      );
    }

    const prefix = `chunk_x${gridX}_z${gridZ}_lod${lodLevel}`;

    // Thin-instance meshes need bounding info rebuilt from instance matrices,
    // otherwise frustum culling uses the tiny source geometry at chunk origin.
    const finishPropMesh = (mesh: Mesh, colors: number[], castShadow: boolean): void => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.metadata = { castShadow, heroRouteDetail: mesh.name };
      if (colors.length > 0) {
        mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
      }
      mesh.thinInstanceRefreshBoundingInfo();
      created.push(mesh);
    };

    if (treeMatrices.length > 0) {
      const trunk = MeshBuilder.CreateCylinder(
        `${prefix}_pine_trunks`,
        { height: 2.7, diameterTop: 0.2, diameterBottom: 0.42, tessellation: 6 },
        this.scene,
      );
      trunk.material = this.materials.pineTrunkMaterial;
      const trunkOffset = Matrix.Translation(0, 1.35, 0);

      let canopy: Mesh;
      if (useOpeningPineCanopy(lodLevel, chunkCenter, this.heightField.getRouteStart())) {
        canopy = new Mesh(`${prefix}_pine_canopies`, this.scene);
        buildOpeningPineCanopy(seed).applyToMesh(canopy, false);
      } else {
        canopy = MeshBuilder.CreateCylinder(
          `${prefix}_pine_canopies`,
          { height: 6.4, diameterTop: 0.08, diameterBottom: 3.3, tessellation: 9, subdivisions: 7 },
          this.scene,
        );
        // Four tiered branch shelves with angular noise jitter in a single
        // mesh: breaks the party-hat cone silhouette from every angle.
        const canopyPos = canopy.getVerticesData(VertexBuffer.PositionKind);
        if (canopyPos) {
          for (let i = 0; i < canopyPos.length; i += 3) {
            const t = clamp01((canopyPos[i + 1] + 3.2) / 6.4);
            const ang = Math.atan2(canopyPos[i + 2], canopyPos[i]);
            const tier = 1.16 - 0.34 * ((t * 4) % 1);
            const jitter = 1 + fbm2D(Math.cos(ang) * 1.8 + 3.7, t * 4.2 + Math.sin(ang) * 1.8, 2) * 0.17;
            canopyPos[i] *= tier * jitter;
            canopyPos[i + 2] *= tier * jitter;
          }
          canopy.updateVerticesData(VertexBuffer.PositionKind, canopyPos);
        }
        canopy.convertToFlatShadedMesh();
        const flatPos = canopy.getVerticesData(VertexBuffer.PositionKind);
        if (flatPos) {
          const gradient = new Float32Array((flatPos.length / 3) * 4);
          for (let v = 0; v < flatPos.length / 3; v++) {
            const t = clamp01((flatPos[v * 3 + 1] + 3.2) / 6.4);
            const tierShade = 0.88 + 0.24 * ((t * 4) % 1);
            const shade = (0.46 + 0.62 * t) * tierShade;
            gradient[v * 4] = shade * 1.02;
            gradient[v * 4 + 1] = shade;
            gradient[v * 4 + 2] = shade * 0.92;
            gradient[v * 4 + 3] = 1;
          }
          canopy.setVerticesData(VertexBuffer.ColorKind, gradient, false, 4);
        }
      }
      canopy.material = this.materials.pineFoliageMaterial;
      const canopyOffset = Matrix.Translation(0, 4.75, 0);

      for (const m of treeMatrices) {
        trunk.thinInstanceAdd(trunkOffset.multiply(m));
        canopy.thinInstanceAdd(canopyOffset.multiply(m));
      }
      const trunkColors = treeColors.map((c, i) => (i % 4 === 3 ? 1 : 0.82 + c * 0.22));
      finishPropMesh(trunk, trunkColors, false);
      finishPropMesh(canopy, treeColors, true);
    }

    if (shrubMatrices.length > 0) {
      const shrub = displacedRockMesh(this.scene, `${prefix}_shrubs`, 0.78, 1, seed * 0.001 + 11);
      shrub.material = this.materials.shrubMaterial;
      for (const m of shrubMatrices) shrub.thinInstanceAdd(m);
      finishPropMesh(shrub, shrubColors, true);
    }

    if (tuftMatrices.length > 0) {
      const tuft = MeshBuilder.CreateCylinder(
        `${prefix}_grass_tufts`,
        { height: 0.58, diameterTop: 0.03, diameterBottom: 0.62, tessellation: 7, subdivisions: 1 },
        this.scene,
      );
      const tuftPos = tuft.getVerticesData(VertexBuffer.PositionKind);
      if (tuftPos) {
        for (let i = 0; i < tuftPos.length; i += 3) {
          const t = clamp01((tuftPos[i + 1] + 0.29) / 0.58);
          const ang = Math.atan2(tuftPos[i + 2], tuftPos[i]);
          const flare = 1 + fbm2D(Math.cos(ang) * 2.4, t * 2 + Math.sin(ang) * 2.4, 2) * 0.3;
          tuftPos[i] *= flare;
          tuftPos[i + 2] *= flare;
        }
        tuft.updateVerticesData(VertexBuffer.PositionKind, tuftPos);
      }
      tuft.convertToFlatShadedMesh();
      tuft.material = this.materials.shrubMaterial;
      for (const m of tuftMatrices) tuft.thinInstanceAdd(m);
      finishPropMesh(tuft, tuftColors, false);
    }

    if (boulderMatrices.length > 0) {
      const boulder = displacedRockMesh(this.scene, `${prefix}_boulders`, 1, 1, seed * 0.001 - 7);
      boulder.material = this.materials.boulderMaterial;
      for (const m of boulderMatrices) boulder.thinInstanceAdd(m);
      finishPropMesh(boulder, boulderColors, true);
    }

    return created;
  }
}
