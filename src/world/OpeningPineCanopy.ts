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
const CROWN_PROFILE = [
  // Height, branch reach, variation, canopy tint. Alternating branch
  // skirts/inner whorls create open notches and shadowed bough undersides.
  [-3.12, 0.34, 0.12, 0.43],
  [-2.74, 1.67, 0.29, 0.74],
  [-2.02, 0.79, 0.14, 0.93],
  [-1.56, 1.37, 0.22, 0.73],
  [-0.74, 0.56, 0.13, 1.02],
  [-0.28, 1.04, 0.19, 0.82],
  [0.58, 0.36, 0.09, 1.08],
  [1.12, 0.64, 0.14, 0.94],
  [1.98, 0.18, 0.05, 1.13],
] as const;

/** Indexed, closed, branch-layered crown. Same 144 triangles as the cone. */
export function buildOpeningPineCanopy(seed: number): VertexData {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const phase = (((seed >>> 0) % 1009) / 1009) * Math.PI * 2;
  const vertex = (x: number, y: number, z: number, shade: number) => {
    positions.push(x, y, z);
    // Directional planar mapping keeps the procedural foliage normal
    // usable without introducing a cylindrical UV seam.
    uvs.push(0.5 + x * 0.23 + z * 0.16, (y + 3.2) / 6.4 + z * 0.11);
    colors.push(shade * 1.01, shade, shade * 0.91, 1);
  };
  for (let ring = 0; ring < CROWN_PROFILE.length; ring++) {
    const [height, reach, irregularity, shade] = CROWN_PROFILE[ring];
    const skirt = ring % 2 === 1;
    for (let side = 0; side < SIDES; side++) {
      const angle = side * (2 * Math.PI / SIDES) + (ring % 3 - 1) * 0.16;
      const swing = Math.cos(angle * 3 + phase + ring * 0.53);
      const fold = Math.sin(angle * 2 - phase * 0.72 + ring * 0.91);
      const radius = reach + irregularity * (swing * 0.8 + fold * 0.4);
      const y = height + (skirt ? 0.14 : 0.07) * (fold - swing * 0.45);
      vertex(
        Math.cos(angle) * radius + (height + 3.2) * 0.024,
        y,
        Math.sin(angle) * radius * 0.94,
        shade * (1 + fold * 0.09 + swing * 0.06),
      );
    }
  }
  const bottom = positions.length / 3;
  vertex(0, -3.2, 0, 0.43);
  const top = positions.length / 3;
  vertex(0.18, 3.2, -0.06, 1.19);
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
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.colors = colors;
  return data;
}
