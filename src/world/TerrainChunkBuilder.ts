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
  type MountainHeightField,
  type WaterCrossingSpec,
  type WaterQueryResult,
} from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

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
 * at lodLevel=0, animated water-crossing fords (0.35-0.55 m deep), and ThinInstance foliage/boulders.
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
    const vertex = (wx: number, wz: number) => {
        const vIdx = edges.length;
        const info = this.heightField.sampleSurfaceInfo(wx, wz);
        const wy = info.height;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        edges.push(info.distToRoadEdgeM);
        positions[vIdx * 3] = wx - worldCenter.x;
        positions[vIdx * 3 + 1] = wy - worldCenter.y;
        positions[vIdx * 3 + 2] = wz - worldCenter.z;

        uvs[vIdx * 2] = wx / 150;
        uvs[vIdx * 2 + 1] = (wz + wy * 0.44) / 150;

        // Vertex color splatting: road surface vs rock wall vs alpine tundra/snow.
        // Multi-scale breakup (macro patches / meso / fine speckle) so large
        // slopes and the road ribbon don't read as flat-shaded color bands;
        // the 512px detail texture only covers ~8 m per repeat.
        const n = fbm2D(wx * 0.045, wz * 0.045, 2) * 0.08;
        const macro = fbm2D(wx * 0.011, wz * 0.011, 2); // ~90 m patches
        const speckle = fbm2D(wx * 0.4, wz * 0.4, 2); // scree/stone speckle
        let r = 0.42;
        let g = 0.41;
        let b = 0.39;

        if (info.isRoad || info.distToRoadEdgeM < 0.75) {
          // distToRoadEdgeM is negative inside the road: depth from the edge.
          // Wheel-polished bands sit ~0.5-1.1 m in from each edge on the
          // single-lane shelf; darken them (compacted, dust-free) and lighten
          // the loose crown/shoulder. Vertex refinement near the road is
          // ~0.7 m, so these bands resolve instead of smearing.
          const depthFromEdge = clamp(-info.distToRoadEdgeM, 0, 2.5);
          const rutBand = info.isRoad
            ? Math.exp(-Math.pow((depthFromEdge - 0.8) / 0.34, 2))
            : 0;
          const shoulderFade = info.isRoad ? 1 : clamp01(1 - info.distToRoadEdgeM / 0.75);

          if (info.surface === 'mud') {
            r = 0.34 + n * 0.5 + macro * 0.03;
            g = 0.25 + n * 0.4 + macro * 0.02;
            b = 0.17 + n * 0.3;
            const rutDark = 1 - rutBand * 0.38; // wet, churned wheel lines
            r *= rutDark;
            g *= rutDark;
            b *= 1 - rutBand * 0.3;
          } else if (info.surface === 'water_crossing') {
            r = 0.29 + n * 0.3;
            g = 0.33 + n * 0.3;
            b = 0.36 + n * 0.3;
          } else if (info.surface === 'rock') {
            r = 0.45 + n * 0.6 + speckle * 0.03;
            g = 0.43 + n * 0.6 + speckle * 0.03;
            b = 0.4 + n * 0.5 + speckle * 0.025;
            const rutDark = 1 - rutBand * 0.16;
            r *= rutDark;
            g *= rutDark;
            b *= rutDark;
          } else {
            // gravel: pale dust on the crown, darker compacted wheel lines
            r = 0.51 + n * 0.6 + macro * 0.035 + speckle * 0.02;
            g = 0.47 + n * 0.6 + macro * 0.03 + speckle * 0.02;
            b = 0.4 + n * 0.5 + macro * 0.02;
            const rutDark = 1 - rutBand * 0.24;
            r *= rutDark;
            g *= rutDark * 0.99;
            b *= 1 - rutBand * 0.18;
          }

          if (!info.isRoad) {
            // Dirt/scree shoulder apron: fade road color into talus instead of
            // a hard 0.75 m color cliff at the shelf edge.
            const talus = 0.4 + speckle * 0.045 + macro * 0.03;
            r = lerp(talus * 1.04, r, shoulderFade);
            g = lerp(talus * 0.96, g, shoulderFade);
            b = lerp(talus * 0.85, b, shoulderFade);
          }
        } else {
          // Estimate local slope quickly from adjacent macro/surface height
          const hDx = this.heightField.sampleGroundHeight(wx + 2.5, wz) - wy;
          const hDz = this.heightField.sampleGroundHeight(wx, wz + 2.5) - wy;
          const slopeApprox = Math.hypot(hDx, hDz) / 2.5;

          // Patchy snowline: macro noise breaks the altitude gradient into
          // lingering snowfields vs bare rock instead of a smooth contour band.
          const snowMask =
            clamp01((wy - 3440 + macro * 130) / 260) * clamp01(1.15 - slopeApprox * 0.75);
          const grassMask =
            clamp01(1 - slopeApprox * 1.35) * clamp01(1 - (wy - 3320) / 380) * clamp01(info.distToRoadEdgeM / 3.0);

          // Base Himalayan schist: sedimentary strata banding by altitude
          // (warped by macro noise), steep faces darker/fresher, moderate
          // slopes paler scree.
          const strata = Math.sin(wy * 0.055 + macro * 2.4) * 0.5 + 0.5;
          const steep = clamp01((slopeApprox - 0.55) * 1.4);
          const scree = clamp01(1 - Math.abs(slopeApprox - 0.42) * 2.4);
          const rockLum = 0.37 + n * 0.7 + macro * 0.035 + speckle * 0.035 - steep * 0.055 + scree * 0.045;
          r = rockLum * (0.99 + strata * 0.09); // warm ochre bands
          g = rockLum * (0.97 + strata * 0.03);
          b = rockLum * (0.95 - strata * 0.05); // cool grey bands

          // Dust/talus apron hugging the road shelf before vegetation starts
          const apron = clamp01(1 - (info.distToRoadEdgeM - 0.75) / 3.2);
          if (apron > 0.01) {
            const dust = 0.42 + speckle * 0.04 + macro * 0.025;
            r = lerp(r, dust * 1.05, apron * 0.55);
            g = lerp(g, dust * 0.95, apron * 0.55);
            b = lerp(b, dust * 0.82, apron * 0.55);
          }

          // Blend alpine lichen/grass on gentler slopes; dry straw patches at
          // macro scale and yellowing with altitude keep it from reading as lawn.
          if (grassMask > 0.01) {
            const dry = clamp01((macro - 0.05) * 1.8) * 0.6 + clamp01((wy - 3180) / 420) * 0.3;
            const gr = lerp(0.26, 0.42, dry) + n * 0.4;
            const gg = lerp(0.37, 0.4, dry) + n * 0.5;
            const gb = lerp(0.2, 0.24, dry) + n * 0.3;
            r = lerp(r, gr, grassMask * 0.85);
            g = lerp(g, gg, grassMask * 0.85);
            b = lerp(b, gb, grassMask * 0.85);
          }

          // Blend high-altitude frost/snow; blue-shadow tint in the patchy
          // transition zone, near-white on established snowfields.
          if (snowMask > 0.01) {
            const fresh = clamp01(snowMask * 1.6 - 0.35);
            r = lerp(r, lerp(0.62, 0.88, fresh), snowMask * 0.85);
            g = lerp(g, lerp(0.7, 0.9, fresh), snowMask * 0.85);
            b = lerp(b, lerp(0.85, 0.95, fresh), snowMask * 0.85);
          }
        }

        colors[vIdx * 4] = clamp01(r);
        colors[vIdx * 4 + 1] = clamp01(g);
        colors[vIdx * 4 + 2] = clamp01(b);
        colors[vIdx * 4 + 3] = 1.0;
        if (info.isRoad) {
          // Warm boost compensates texture x vertex-color double darkening on
          // the driving surface. Slightly reduced from 1.65/1.46/1.24 so the
          // pale gravel crown doesn't clip under ACES tone mapping.
          const tint = 1 + 0.12 * fbm2D(wx * 2, wz * 2, 2);
          colors[vIdx * 4] *= 1.56 * tint;
          colors[vIdx * 4 + 1] *= 1.4 * tint;
          colors[vIdx * 4 + 2] *= 1.21 * tint;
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

    // Spawn ThinInstance mountain pines, alpine shrubs, and off-road boulders
    if (lodLevel <= 1 && vegetationDensity > 0.01) {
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
      );
      childMeshes.push(...propMeshes);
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
    const fordMesh = MeshBuilder.CreateBox(
      `${chunkId}_${ford.id}`,
      {
        width: ford.widthM * 1.35,
        height: 0.05,
        depth: ford.lengthM * 0.92,
      },
      this.scene,
    );
    fordMesh.parent = parent;
    fordMesh.position.set(
      ford.centerWorldPos.x - chunkCenter.x,
      ford.waterSurfaceY - chunkCenter.y,
      ford.centerWorldPos.z - chunkCenter.z,
    );
    const yaw = Math.atan2(ford.tangent.x, ford.tangent.z);
    fordMesh.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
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
  ): Mesh[] {
    const created: Mesh[] = [];
    const seed = ((gridX * 73856093) ^ (gridZ * 19349663) ^ 0x5f3759df) | 0;
    const rng = seededRandom(seed);
    const density = clamp(vegetationDensity, 0.1, 1.4);

    const maxTrees = Math.round((lodLevel === 0 ? 48 : 20) * density);
    const maxShrubs = lodLevel === 0 ? Math.round(52 * density) : 0;
    const maxBoulders = Math.round((lodLevel === 0 ? 34 : 14) * density);

    const treeMatrices: Matrix[] = [];
    const shrubMatrices: Matrix[] = [];
    const boulderMatrices: Matrix[] = [];
    // Per-instance RGBA tints (multiplied into the shared material albedo).
    // Without these every pine/shrub/boulder in a chunk is the identical flat
    // color, which reads as clones no matter how good the material is.
    const treeColors: number[] = [];
    const shrubColors: number[] = [];
    const boulderColors: number[] = [];

    // Mountain pine placement (never on road shelf or passing bays)
    for (let i = 0; i < maxTrees * 2 && treeMatrices.length < maxTrees; i++) {
      const wx = minX + 4 + rng() * (sizeM - 8);
      const wz = minZ + 4 + rng() * (sizeM - 8);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 4.5 || info.height > 3480) continue;

      const hDx = this.heightField.sampleGroundHeight(wx + 2, wz) - info.height;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 2) - info.height;
      if (Math.hypot(hDx, hDz) / 2 > 0.78) continue;

      const scale = 0.75 + rng() * 0.95;
      const yaw = rng() * Math.PI * 2;
      const mat = Matrix.Compose(
        new Vector3(scale, scale * (0.9 + rng() * 0.3), scale),
        Quaternion.FromEulerAngles(0, yaw, 0),
        new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y - 0.15, wz - chunkCenter.z),
      );
      treeMatrices.push(mat);
      // Blue-green shade trees through sun-yellowed pines; a few pale/dry ones.
      const tone = 0.72 + rng() * 0.5;
      const yellow = rng();
      treeColors.push(
        tone * (0.82 + yellow * 0.34),
        tone * (0.95 + yellow * 0.14),
        tone * (0.95 - yellow * 0.3),
        1,
      );
    }

    // Alpine shrubs (lodLevel 0 only)
    for (let i = 0; i < maxShrubs * 2 && shrubMatrices.length < maxShrubs; i++) {
      const wx = minX + 3 + rng() * (sizeM - 6);
      const wz = minZ + 3 + rng() * (sizeM - 6);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 3.4 || info.height > 3560) continue;

      const hDx = this.heightField.sampleGroundHeight(wx + 1.5, wz) - info.height;
      const hDz = this.heightField.sampleGroundHeight(wx, wz + 1.5) - info.height;
      if (Math.hypot(hDx, hDz) / 1.5 > 0.95) continue;

      const sx = 0.6 + rng() * 0.9;
      const sy = 0.45 + rng() * 0.55;
      const yaw = rng() * Math.PI * 2;
      shrubMatrices.push(
        Matrix.Compose(
          new Vector3(sx, sy, sx * (0.85 + rng() * 0.3)),
          Quaternion.FromEulerAngles(0, yaw, 0),
          new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y + 0.12, wz - chunkCenter.z),
        ),
      );
      const tone = 0.7 + rng() * 0.55;
      const dry = rng();
      shrubColors.push(
        tone * (0.85 + dry * 0.45),
        tone * (0.95 + dry * 0.1),
        tone * (0.85 - dry * 0.25),
        1,
      );
    }

    // Off-road mountain boulders (zero guardrail/barrier alignment, purely natural scatter)
    for (let i = 0; i < maxBoulders * 2 && boulderMatrices.length < maxBoulders; i++) {
      const wx = minX + 3 + rng() * (sizeM - 6);
      const wz = minZ + 3 + rng() * (sizeM - 6);
      const info = this.heightField.sampleSurfaceInfo(wx, wz);
      if (info.isRoad || info.distToRoadEdgeM < 4.2) continue;

      const scale = 0.65 + rng() * 1.75;
      const mat = Matrix.Compose(
        new Vector3(scale * (0.8 + rng() * 0.5), scale * (0.65 + rng() * 0.45), scale * (0.8 + rng() * 0.5)),
        Quaternion.FromEulerAngles(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6),
        new Vector3(wx - chunkCenter.x, info.height - chunkCenter.y + scale * 0.15, wz - chunkCenter.z),
      );
      boulderMatrices.push(mat);
      // Warm sun-bleached through cool blue-grey schist blocks.
      const tone = 0.78 + rng() * 0.42;
      const warm = rng();
      boulderColors.push(
        tone * (0.94 + warm * 0.14),
        tone * (0.95 + warm * 0.04),
        tone * (1.02 - warm * 0.14),
        1,
      );
    }

    const prefix = `chunk_x${gridX}_z${gridZ}_lod${lodLevel}`;

    // Thin-instance meshes need their bounding info rebuilt from the instance
    // matrices, otherwise frustum culling uses the tiny source geometry at the
    // chunk origin and whole prop sets pop out while still on screen.
    const finishPropMesh = (mesh: Mesh, colors: number[]): void => {
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      if (colors.length > 0) {
        mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
      }
      mesh.thinInstanceRefreshBoundingInfo();
      created.push(mesh);
    };

    if (treeMatrices.length > 0) {
      const trunk = MeshBuilder.CreateCylinder(
        `${prefix}_pine_trunks`,
        { height: 2.6, diameterTop: 0.22, diameterBottom: 0.38, tessellation: 6 },
        this.scene,
      );
      trunk.material = this.materials.pineTrunkMaterial;
      const trunkOffset = Matrix.Translation(0, 1.3, 0);

      const canopy = MeshBuilder.CreateCylinder(
        `${prefix}_pine_canopies`,
        { height: 6.2, diameterTop: 0.1, diameterBottom: 3.1, tessellation: 8, subdivisions: 6 },
        this.scene,
      );
      // Tiered conifer silhouette in a single mesh (no extra draw call):
      // sawtooth radius profile gives three branch shelves instead of a
      // smooth party-hat cone, flat shading sells the faceted needle masses,
      // and a vertex-color gradient darkens the shaded interior/base.
      const canopyPos = canopy.getVerticesData(VertexBuffer.PositionKind);
      if (canopyPos) {
        for (let i = 0; i < canopyPos.length; i += 3) {
          const t = clamp01((canopyPos[i + 1] + 3.1) / 6.2);
          const tier = 1.14 - 0.32 * ((t * 3) % 1);
          canopyPos[i] *= tier;
          canopyPos[i + 2] *= tier;
        }
        canopy.updateVerticesData(VertexBuffer.PositionKind, canopyPos);
      }
      canopy.convertToFlatShadedMesh();
      const flatPos = canopy.getVerticesData(VertexBuffer.PositionKind);
      if (flatPos) {
        const gradient = new Float32Array((flatPos.length / 3) * 4);
        for (let v = 0; v < flatPos.length / 3; v++) {
          const t = clamp01((flatPos[v * 3 + 1] + 3.1) / 6.2);
          const shade = 0.52 + 0.58 * t;
          gradient[v * 4] = shade * 1.02;
          gradient[v * 4 + 1] = shade;
          gradient[v * 4 + 2] = shade * 0.92;
          gradient[v * 4 + 3] = 1;
        }
        canopy.setVerticesData(VertexBuffer.ColorKind, gradient, false, 4);
      }
      canopy.material = this.materials.pineFoliageMaterial;
      const canopyOffset = Matrix.Translation(0, 4.6, 0);

      for (const m of treeMatrices) {
        trunk.thinInstanceAdd(trunkOffset.multiply(m));
        canopy.thinInstanceAdd(canopyOffset.multiply(m));
      }
      // Trunks get a muted version of the canopy tint (same instance order).
      const trunkColors = treeColors.map((c, i) => (i % 4 === 3 ? 1 : 0.82 + c * 0.22));
      finishPropMesh(trunk, trunkColors);
      finishPropMesh(canopy, treeColors);
    }

    if (shrubMatrices.length > 0) {
      const shrub = MeshBuilder.CreateIcoSphere(
        `${prefix}_shrubs`,
        { radius: 0.75, subdivisions: 1 },
        this.scene,
      );
      shrub.convertToFlatShadedMesh();
      shrub.material = this.materials.shrubMaterial;
      for (const m of shrubMatrices) {
        shrub.thinInstanceAdd(m);
      }
      finishPropMesh(shrub, shrubColors);
    }

    if (boulderMatrices.length > 0) {
      const boulder = MeshBuilder.CreatePolyhedron(
        `${prefix}_boulders`,
        { type: 1, size: 0.85 },
        this.scene,
      );
      boulder.convertToFlatShadedMesh();
      boulder.material = this.materials.boulderMaterial;
      for (const m of boulderMatrices) {
        boulder.thinInstanceAdd(m);
      }
      finishPropMesh(boulder, boulderColors);
    }

    return created;
  }
}
