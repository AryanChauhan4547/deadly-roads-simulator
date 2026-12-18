import type { Vec3 } from '../schemas/index.ts';
import {
  CHUNK_SIZE_M,
  chunkIdFor,
  type BuiltTerrainChunk,
  type TerrainChunkBuilder,
} from './TerrainChunkBuilder.ts';

export interface ChunkStreamerOptions {
  activePhysicsRadiusM?: number;
  midLodRadiusM?: number;
  vistaRadiusM?: number;
  vegetationDensity?: number;
}

/**
 * Streams 256 m Himalayan terrain chunks in a 650 m active physics/detail bubble (lodLevel = 0)
 * and 2,200 m vista bubble (lodLevel = 1 / 2), cleanly disposing out-of-range geometries and
 * Havok bodies to keep memory bounded.
 */
export class ChunkStreamer {
  private readonly builder: TerrainChunkBuilder;
  private readonly chunks = new Map<string, BuiltTerrainChunk>();
  private readonly activePhysicsRadiusM: number;
  private readonly midLodRadiusM: number;
  private readonly vistaRadiusM: number;
  private vegetationDensity: number;
  private cachedVertexCount = 0;
  private pendingTask?: ReturnType<typeof setTimeout>;
  private settledAt?: Vec3;

  // Keep geometry construction outside the 120 Hz vehicle tick. The loaded
  // physics radius leaves ample margin for small movements between scans.
  public requestAround(pos: Vec3): void {
    if (this.pendingTask !== undefined) return;
    if (this.settledAt && Math.hypot(pos.x-this.settledAt.x,pos.z-this.settledAt.z) < 12) return;
    this.pendingTask = setTimeout(() => {
      this.pendingTask = undefined;
      this.update(pos,1);
    },0);
  }

  constructor(builder: TerrainChunkBuilder, options: ChunkStreamerOptions = {}) {
    this.builder = builder;
    this.activePhysicsRadiusM = options.activePhysicsRadiusM ?? 480;
    this.midLodRadiusM = options.midLodRadiusM ?? 820;
    this.vistaRadiusM = options.vistaRadiusM ?? 1300;
    this.vegetationDensity = options.vegetationDensity ?? 0.85;
  }

  public get activeChunkCount(): number {
    return this.chunks.size;
  }

  public get activePhysicsChunkCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.spec.lodLevel === 0) count++;
    }
    return count;
  }

  public get activeVertexCount(): number {
    return this.cachedVertexCount;
  }

  public getLoadedChunks(): readonly BuiltTerrainChunk[] {
    return Array.from(this.chunks.values());
  }

  /** On-demand benchmark evidence only. Never enumerate instances in the game loop. */
  public getTerrainBuildEvidence() {
    const nearChunksByBuildDensity: Record<string, number> = {};
    let thinInstanceSources = 0, residentThinInstances = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.spec.lodLevel === 2) continue; // bare vista terrain, no scattered detail
      const key = String(chunk.buildVegetationDensity);
      nearChunksByBuildDensity[key] = (nearChunksByBuildDensity[key] ?? 0) + 1;
      for (const mesh of chunk.childMeshes) {
        if (mesh.thinInstanceCount > 0) {
          thinInstanceSources++;
          residentThinInstances += mesh.thinInstanceCount;
        }
      }
    }
    return { configuredDensity: this.vegetationDensity, nearChunksByBuildDensity,
      thinInstanceSources, residentThinInstances };
  }

  public getChunk(chunkId: string): BuiltTerrainChunk | undefined {
    return this.chunks.get(chunkId);
  }

  public setVegetationDensity(density: number, rebuildLoaded = false): void {
    const clamped = Math.max(0.1, Math.min(1.5, density));
    if (Math.abs(clamped - this.vegetationDensity) < 0.02) return;
    this.vegetationDensity = clamped;
    if (rebuildLoaded) {
      const existing = Array.from(this.chunks.values()).map((c) => ({
        gridX: c.spec.gridX,
        gridZ: c.spec.gridZ,
        lodLevel: c.spec.lodLevel,
      }));
      this.clearAll();
      for (const item of existing) {
        const chunk = this.builder.buildChunk(
          item.gridX,
          item.gridZ,
          item.lodLevel,
          this.vegetationDensity,
        );
        this.chunks.set(chunk.spec.chunkId, chunk);
      }
      this.recomputeVertexCount();
    }
  }

  /**
   * Synchronously builds all chunks around `playerWorldPos` (used at startup or after teleport/test placement)
   * so all lodLevel=0 Havok colliders exist immediately before vehicle simulation steps.
   */
  public preloadAround(playerWorldPos: Vec3): void {
    this.update(playerWorldPos, Number.MAX_SAFE_INTEGER);
  }

  /**
   * Updates streamed chunks around `playerWorldPos`.
   * Prioritizes closest lodLevel=0 physics chunks first and caps builds per frame when driving.
   */
  public update(playerWorldPos: Vec3, maxBuildsPerFrame = 4): void {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    const disposeRadius = this.vistaRadiusM + halfDiag + 80;
    const disposeRadiusSq = disposeRadius * disposeRadius;

    // 1. Dispose out-of-range chunks first
    let changed = false;
    for (const [id, chunk] of this.chunks) {
      const dx = chunk.worldCenter.x - playerWorldPos.x;
      const dz = chunk.worldCenter.z - playerWorldPos.z;
      if (dx * dx + dz * dz > disposeRadiusSq) {
        chunk.dispose();
        this.chunks.delete(id);
        changed = true;
      }
    }

    // 2. Collect desired chunks within vistaRadiusM
    const gridRadius = Math.ceil((this.vistaRadiusM + halfDiag) / CHUNK_SIZE_M);
    const centerGX = Math.floor(playerWorldPos.x / CHUNK_SIZE_M);
    const centerGZ = Math.floor(playerWorldPos.z / CHUNK_SIZE_M);

    const pending: Array<{
      id: string;
      gx: number;
      gz: number;
      lod: 0 | 1 | 2;
      distSq: number;
    }> = [];

    const maxIncludeDist = this.vistaRadiusM + halfDiag;
    const maxIncludeDistSq = maxIncludeDist * maxIncludeDist;

    for (let dz = -gridRadius; dz <= gridRadius; dz++) {
      for (let dx = -gridRadius; dx <= gridRadius; dx++) {
        const gx = centerGX + dx;
        const gz = centerGZ + dz;
        const cx = (gx + 0.5) * CHUNK_SIZE_M;
        const cz = (gz + 0.5) * CHUNK_SIZE_M;
        const ddx = cx - playerWorldPos.x;
        const ddz = cz - playerWorldPos.z;
        const distSq = ddx * ddx + ddz * ddz;
        if (distSq > maxIncludeDistSq) continue;

        const dist = Math.sqrt(distSq);
        const targetLod = this.selectLodLevel(dist);
        const id = chunkIdFor(gx, gz);
        const existing = this.chunks.get(id);

        if (!existing) {
          pending.push({ id, gx, gz, lod: targetLod, distSq });
        } else if (existing.spec.lodLevel !== targetLod) {
          // Apply 45 m hysteresis so LOD transitions don't thrash at chunk boundaries
          if (this.shouldSwitchLod(existing.spec.lodLevel, targetLod, dist)) {
            pending.push({ id, gx, gz, lod: targetLod, distSq });
          }
        }
      }
    }

    // Build closest / physics-critical chunks first
    pending.sort((a, b) => a.distSq - b.distSq);

    const budget = Math.max(1, maxBuildsPerFrame);
    const count = Math.min(budget, pending.length);
    this.settledAt = count === pending.length ? {...playerWorldPos} : undefined;
    for (let i = 0; i < count; i++) {
      const item = pending[i];
      const existing = this.chunks.get(item.id);
      if (existing) {
        existing.dispose();
        this.chunks.delete(item.id);
      }
      const built = this.builder.buildChunk(item.gx, item.gz, item.lod, this.vegetationDensity);
      this.chunks.set(item.id, built);
      changed = true;
    }

    if (changed) {
      this.recomputeVertexCount();
    }
  }

  public clearAll(): void {
    clearTimeout(this.pendingTask);
    this.pendingTask = undefined;
    this.settledAt = undefined;
    for (const chunk of this.chunks.values()) {
      chunk.dispose();
    }
    this.chunks.clear();
    this.cachedVertexCount = 0;
  }

  public dispose(): void {
    this.clearAll();
  }

  private selectLodLevel(distFromCenterM: number): 0 | 1 | 2 {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    if (distFromCenterM <= this.activePhysicsRadiusM + halfDiag) {
      return 0;
    }
    if (distFromCenterM <= this.midLodRadiusM + halfDiag) {
      return 1;
    }
    return 2;
  }

  private shouldSwitchLod(current: 0 | 1 | 2, target: 0 | 1 | 2, distM: number): boolean {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    const hysteresis = 45;
    if (current === 0 && target > 0) {
      return distM > this.activePhysicsRadiusM + halfDiag + hysteresis;
    }
    if (current === 1 && target === 0) {
      return distM <= this.activePhysicsRadiusM + halfDiag;
    }
    if (current === 1 && target === 2) {
      return distM > this.midLodRadiusM + halfDiag + hysteresis;
    }
    if (current === 2 && target < 2) {
      return distM <= this.midLodRadiusM + halfDiag;
    }
    return true;
  }

  private recomputeVertexCount(): void {
    let total = 0;
    for (const chunk of this.chunks.values()) {
      total += chunk.vertexCount;
    }
    this.cachedVertexCount = total;
  }
}
