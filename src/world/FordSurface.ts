import type { RoadSample, Vec3 } from '../schemas/index.ts';

const LATERAL_FRACTIONS = [-1, -0.75, 0.75, 1] as const;
const ROW_INDICES = (LATERAL_FRACTIONS.length - 1) * 6;

/** World-space geometry shared by the water material and the vehicle's query. */
export interface FordSurface {
  vertices: Vec3[];
  indices: number[];
  uvs: number[];
  bankFade: number[];
  /** Packed xmin, xmax, zmin, zmax for each strip; avoids walking every triangle in a long ford. */
  stripBounds: number[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Four lateral samples per station give the shoreline a soft, narrow fringe. Sloped sheet-flow, not a level lake or a fluid solver. */
export function buildFordSurface(
  sampleAt: (fraction: number) => RoadSample,
  lengthM: number,
): FordSurface {
  const vertices: Vec3[] = [], indices: number[] = [], uvs: number[] = [], bankFade: number[] = [];
  const stripBounds: number[] = [];
  // Even interval count includes the authored midpoint; finite per-ford geometry budget.
  const intervals = Math.min(96, Math.max(4, 2 * Math.ceil(lengthM / 6)));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let distanceM = 0, previous: Vec3 | undefined;
  for (let i = 0; i <= intervals; i++) {
    const sample = sampleAt(i / intervals);
    const pos = sample.worldPos;
    if (previous) distanceM += Math.hypot(pos.x - previous.x, pos.z - previous.z);
    previous = pos;
    // Ends stay below the dry road; the terrain bed dips beneath the sheet in the ford.
    // Stop within the real shelf, rather than extending a rectangular plane above the ravine.
    const halfWidth = sample.widthM * 0.5 + 0.12;
    const downhill = sample.cliffSide === 'left' ? -1 : 1;
    for (const side of LATERAL_FRACTIONS) {
      const lateral = (sample.shelfOffsetM ?? 0) + side * halfWidth;
      const x = pos.x + sample.right.x * lateral, z = pos.z + sample.right.z * lateral;
      vertices.push({ x, y: pos.y - 0.04 - 0.009 * lateral * downhill, z });
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      // UVs orient the existing ripple animation toward this side of the ravine.
      uvs.push(-downhill * lateral / 4, distanceM / 4);
      bankFade.push(Math.abs(side) === 1 ? 0 : 1);
    }
    if (i > 0) {
      const n = LATERAL_FRACTIONS.length, start = (i - 1) * n;
      const a = vertices[start], b = vertices[start + n - 1];
      const c = vertices[start + n], d = vertices[start + 2 * n - 1];
      stripBounds.push(Math.min(a.x, b.x, c.x, d.x), Math.max(a.x, b.x, c.x, d.x),
        Math.min(a.z, b.z, c.z, d.z), Math.max(a.z, b.z, c.z, d.z));
      for (let col = 0; col < n - 1; col++) {
        const v = start + col;
        indices.push(v, v + 1, v + n, v + 1, v + n + 1, v + n);
      }
    }
  }
  return { vertices, indices, uvs, bankFade, stripBounds, minX, maxX, minZ, maxZ };
}

/** Exact barycentric elevation of the rendered ribbon. Bounding-box rejection is
 * the whole dry-route hot path; no terrain or mesh traversal for distant vehicles. */
export function fordSurfaceYAt(surface: FordSurface, x: number, z: number): number | null {
  if (x < surface.minX || x > surface.maxX || z < surface.minZ || z > surface.maxZ) return null;
  const { vertices, indices, stripBounds } = surface;
  for (let k = 0; k < stripBounds.length; k += 4) {
    if (x < stripBounds[k] || x > stripBounds[k + 1] || z < stripBounds[k + 2] || z > stripBounds[k + 3]) continue;
    const start = k / 4 * ROW_INDICES;
    for (let i = start; i < start + ROW_INDICES; i += 3) {
      const a = vertices[indices[i]], b = vertices[indices[i + 1]], c = vertices[indices[i + 2]];
      const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-8) continue;
      const u = ((x - a.x) * cz - (z - a.z) * cx) / det;
      const v = (bx * (z - a.z) - bz * (x - a.x)) / det;
      if (u >= -1e-7 && v >= -1e-7 && u + v <= 1.0000001) {
        return a.y + u * (b.y - a.y) + v * (c.y - a.y);
      }
    }
  }
  return null;
}

/** The position is the bottom-of-wheel datum of this chassis. A vehicle above
 * the surface is not immersed; suspension compression cannot exceed bed depth. */
export function vehicleImmersionM(water: { depthM: number; waterSurfaceY: number }, wheelDatumY: number): number {
  return Math.max(0, Math.min(water.depthM, water.waterSurfaceY - wheelDatumY));
}
