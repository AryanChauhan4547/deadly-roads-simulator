import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Vec3 } from '../schemas/index.ts';

// The first few turns get the sculpted batch; the rest of the route keeps the
// existing silhouettes at every LOD. Distance is measured from the graph's
// actual start, not a hardcoded scene position.
export function useOpeningPineCanopy(
  lod: number,
  chunkCenter: Vec3,
  routeStart: Readonly<Vec3> | null,
): boolean {
  return lod === 0 && routeStart !== null &&
    Math.hypot(chunkCenter.x - routeStart.x, chunkCenter.z - routeStart.z) <= 720;
}

const SIDES = 8;
// M6: the M5 crown read as a smooth bright-green cone in the menu shot —
// narrow (max radius 1.67 m over 6.4 m of height), smooth normals and
// near-uniform lime vertex colours. Same closed 9-ring topology and the
// same 144-triangle budget, but reshaped as a broad deodar: wide drooping
// branch skirts separated by deep narrow notches, a wandering crown axis,
// per-side reach/droop break-up (some branches short or missing), banded
// tier normals (dark undersides, lit shelf tops) and deep blue-green
// vertex colour so it stops glowing against the terrain.
// Ring layout: [height, reach, reach variation, shade]. Odd rings are the
// drooping skirt tips; even rings are the shadowed inner whorls between
// shelves. The skirt/notch radius ratio (~3:1) is what breaks the cone
// silhouette — keep it large when retuning.
const CROWN_PROFILE = [
  [-2.62, 0.42, 0.14, 0.30],
  [-2.38, 2.42, 0.52, 0.52],
  [-1.52, 0.78, 0.20, 0.66],
  [-1.18, 2.08, 0.46, 0.58],
  [-0.34, 0.64, 0.16, 0.74],
  [0.02, 1.66, 0.38, 0.64],
  [0.82, 0.5, 0.13, 0.82],
  [1.16, 1.18, 0.3, 0.72],
  [1.92, 0.34, 0.1, 0.92],
] as const;

/** Indexed, closed, branch-layered crown. Same 144 triangles as the cone. */
export function buildOpeningPineCanopy(seed: number): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const phase = (((seed >>> 0) % 1009) / 1009) * Math.PI * 2;
  // Deterministic per-side branch break-up: a couple of skirt sides pull
  // in hard (missing/short boughs) so no two silhouettes are round.
  const branchGap = (ring: number, side: number): number => {
    const h = Math.sin(seed * 0.617 + ring * 12.9898 + side * 78.233) * 43758.5453;
    const frac = h - Math.floor(h);
    return frac < 0.16 ? 0.52 + frac : 0.86 + frac * 0.34;
  };
  const vertex = (
    x: number, y: number, z: number, shade: number,
    nx: number, ny: number, nz: number,
  ) => {
    positions.push(x, y, z);
    // Directional planar mapping keeps the procedural foliage normal
    // usable without introducing a cylindrical UV seam.
    uvs.push(0.5 + x * 0.23 + z * 0.16, (y + 2.7) / 6.0 + z * 0.11);
    // Deep blue-green multiplier: the foliage material albedo is bright,
    // so the vertex colour carries the darkness and hue depth. Sunlit
    // shelf tops (high shade) warm slightly toward yellow-green.
    const warm = Math.max(0, shade - 0.62);
    colors.push(
      shade * (0.66 + warm * 0.55),
      shade,
      shade * (0.74 - warm * 0.28),
      1,
    );
    const inv = 1 / Math.max(1e-5, Math.hypot(nx, ny, nz));
    normals.push(nx * inv, ny * inv, nz * inv);
  };
  for (let ring = 0; ring < CROWN_PROFILE.length; ring++) {
    const [height, reach, irregularity, shade] = CROWN_PROFILE[ring];
    const skirt = ring % 2 === 1;
    // Wandering crown axis: each shelf is offset from the last, so the
    // crown leans and steps instead of stacking on one cone axis.
    const axisX = Math.sin(phase + ring * 0.9) * 0.16 + ring * 0.045;
    const axisZ = Math.cos(phase * 0.8 + ring * 0.7) * 0.13;
    for (let side = 0; side < SIDES; side++) {
      const angle = side * (2 * Math.PI / SIDES) + ring * 0.42 + phase * 0.3;
      const swing = Math.cos(angle * 3 + phase + ring * 0.53);
      const fold = Math.sin(angle * 2 - phase * 0.72 + ring * 0.91);
      let radius = reach + irregularity * (swing * 0.8 + fold * 0.4);
      if (skirt) radius *= branchGap(ring, side);
      // Skirt tips droop, unevenly per side; inner whorls stay tucked up.
      const droop = skirt
        ? -0.3 - 0.22 * (0.5 + 0.5 * fold) - (branchGap(ring, side) < 0.7 ? -0.18 : 0)
        : 0.1 * fold;
      const y = height + droop + (skirt ? 0.1 : 0.06) * swing;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      // Banded normals: skirt tips face out/down (shadowed underside),
      // inner whorls face out/up (lit shelf top). This tier banding is
      // what the smooth cone normals were washing out.
      vertex(
        axisX + cosA * radius,
        y,
        axisZ + sinA * radius * 0.92,
        shade * (1 + fold * 0.13 + swing * 0.08),
        cosA * (skirt ? 0.85 : 0.55),
        skirt ? -0.62 : 0.78,
        sinA * (skirt ? 0.85 : 0.55),
      );
    }
  }
  const bottom = positions.length / 3;
  vertex(0, -2.78, 0, 0.2, 0, -1, 0);
  const top = positions.length / 3;
  vertex(0.42, 3.3, -0.1, 1.0, 0.25, 0.95, -0.1);
  for (let side = 0; side < SIDES; side++) {
    const next = (side + 1) % SIDES;
    indices.push(bottom, next, side);
    for (let ring = 0; ring < CROWN_PROFILE.length - 1; ring++) {
      const lower = ring * SIDES;
      const upper = lower + SIDES;
      indices.push(lower + side, lower + next, upper + side);
      indices.push(lower + next, upper + next, upper + side);
    }
    const highest = (CROWN_PROFILE.length - 1) * SIDES;
    indices.push(top, highest + side, highest + next);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.colors = colors;
  return data;
}
