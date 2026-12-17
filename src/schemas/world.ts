export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type SurfaceType = 'gravel' | 'mud' | 'rock' | 'water_crossing' | 'tarmac';
export type CliffSide = 'left' | 'right' | 'both' | 'none';

export interface TerrainChunkSpec {
  chunkId: string;
  gridX: number;
  gridZ: number;
  sizeM: number;
  lodLevel: 0 | 1 | 2;
  boundsMin: Vec3;
  boundsMax: Vec3;
}

export interface WorldOriginState {
  originOffset: Vec3;
  rebaseCount: number;
  rebaseThresholdM: number;
}

export const SURFACE_FRICTION_BASE: Readonly<Record<SurfaceType, number>> = {
  gravel: 0.72,
  rock: 0.84,
  mud: 0.45,
  water_crossing: 0.52,
  tarmac: 0.94,
};

export function worldToLocal(worldPos: Vec3, originOffset: Vec3): Vec3 {
  return {
    x: worldPos.x - originOffset.x,
    y: worldPos.y - originOffset.y,
    z: worldPos.z - originOffset.z,
  };
}

export function localToWorld(localPos: Vec3, originOffset: Vec3): Vec3 {
  return {
    x: localPos.x + originOffset.x,
    y: localPos.y + originOffset.y,
    z: localPos.z + originOffset.z,
  };
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vec3Scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function vec3LengthSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function vec3Length(v: Vec3): number {
  return Math.sqrt(vec3LengthSq(v));
}

export function vec3Distance(a: Vec3, b: Vec3): number {
  return vec3Length(vec3Sub(a, b));
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vec3Normalize(v: Vec3, fallback: Vec3 = { x: 0, y: 0, z: 1 }): Vec3 {
  const len = vec3Length(v);
  if (len <= 1e-8) {
    return { ...fallback };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function vec3Lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}
