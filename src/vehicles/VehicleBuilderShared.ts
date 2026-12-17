import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { AxleSpec, DamageComponentId } from '../schemas/index.ts';
import type {
  DashboardGauges,
  DeformablePart,
  MirrorUnit,
  WheelAssembly,
  WindshieldCrackOverlay,
} from './VehicleMeshTypes.ts';

export interface SharedVehicleMaterials {
  primaryMat: PBRMaterial;
  accentMat: PBRMaterial;
  chassisSteelMat: PBRMaterial;
  chromeMat: PBRMaterial;
  darkSteelMat: PBRMaterial;
  rubberMat: PBRMaterial;
  /** Tyre tread/sidewall rubber (dust-speckled); rubberMat stays plain for mudflaps/wipers. */
  tyreMat: PBRMaterial;
  alloyRimMat: PBRMaterial;
  glassMat: PBRMaterial;
  interiorTrimMat: PBRMaterial;
  seatFabricMat: PBRMaterial;
  crateWoodMat: PBRMaterial;
  headlightMat: StandardMaterial;
  brakeMat: StandardMaterial;
  reverseMat: StandardMaterial;
  leftSignalMat: StandardMaterial;
  rightSignalMat: StandardMaterial;
  markerMat: StandardMaterial;
}

export function hexToColor3(hex: string, fallback = new Color3(0.85, 0.47, 0.02)): Color3 {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) return fallback;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return new Color3(r / 255, g / 255, b / 255);
}

export function createPbrMaterial(
  scene: Scene,
  name: string,
  hex: string,
  metallic: number,
  roughness: number,
  alpha = 1.0,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = hexToColor3(hex);
  mat.metallic = metallic;
  mat.roughness = roughness;
  // No scene.environmentTexture exists yet (sky system owns that); these values
  // are tuned to look right with direct+hemispheric light today and to pick up
  // image-based lighting sensibly if/when an environment texture is added.
  mat.environmentIntensity = 0.85;
  if (alpha < 1.0) {
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  }
  return mat;
}

export function createEmissiveMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive: Color3,
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = diffuse;
  mat.emissiveColor = emissive;
  // Lamp lenses: keep a tight sun glint, not a broad plastic sheen. Emissive
  // values are animated by VehicleAnimationController (up to 1.0, above the
  // Ultra bloom threshold of 0.78), so no extra intensity is baked in here.
  mat.specularColor = new Color3(0.18, 0.18, 0.18);
  mat.specularPower = 48;
  return mat;
}

/** Deterministic PRNG so procedural vehicle textures are identical every load. */
function seededRng(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function makeCanvasTexture(
  scene: Scene,
  name: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (ctx) draw(ctx, size);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = repeat;
  tex.vScale = repeat;
  tex.anisotropicFilteringLevel = 4;
  return tex;
}

/** Converts the grayscale height drawn on a texture into a tangent-space normal map. */
function heightTextureToNormal(tex: DynamicTexture, size: number, strengthZ = 160): void {
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, size, size);
  const heights = img.data.slice();
  const height = (x: number, y: number) =>
    heights[4 * ((((y + size) % size) * size) + ((x + size) % size))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const dx = height(x - 1, y) - height(x + 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const k = 127 / Math.hypot(dx, dy, strengthZ);
      img.data[i] = 128 + dx * k;
      img.data[i + 1] = 128 + dy * k;
      img.data[i + 2] = 128 + strengthZ * k;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update(true);
}

/**
 * Shared dust/grime breakup for painted and steel surfaces: one roughness
 * multiplier map (green channel) + matching subtle normal map, generated once
 * per vehicle bundle at 256px and reused by every body material. Flat-color
 * PBR panels are the biggest "toy model" tell; this gives paint orange-peel /
 * dust patchiness and stops large bus/truck panels reading as CG primitives.
 * Blotches are drawn wrapped (9 offsets) so the texture tiles seamlessly.
 */
function createGrimeMaps(
  scene: Scene,
  prefix: string,
): { roughness: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const blotches: Array<{ x: number; y: number; r: number; a: number }> = [];
  const rng = seededRng(0xdead10);
  for (let i = 0; i < 90; i++) {
    blotches.push({ x: rng() * size, y: rng() * size, r: 12 + rng() * 52, a: 0.05 + rng() * 0.16 });
  }
  const speckle: Array<{ x: number; y: number; r: number; a: number }> = [];
  for (let i = 0; i < 1400; i++) {
    speckle.push({ x: rng() * size, y: rng() * size, r: 0.6 + rng() * 1.8, a: 0.08 + rng() * 0.3 });
  }
  const drawWrapped = (
    ctx: CanvasRenderingContext2D,
    fill: (a: number) => string,
    items: typeof blotches,
  ) => {
    for (const b of items) {
      ctx.fillStyle = fill(b.a);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(b.x + ox, b.y + oy, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  const roughness = makeCanvasTexture(scene, `${prefix}-grime-rough`, size, (ctx) => {
    // Base multiplier ~0.78; dust patches push toward 1.0 (fully rough).
    ctx.fillStyle = 'rgb(0,199,0)';
    ctx.fillRect(0, 0, size, size);
    drawWrapped(ctx, (a) => `rgba(0,255,0,${a})`, blotches);
    drawWrapped(ctx, (a) => `rgba(0,255,0,${a * 0.7})`, speckle);
  }, 2);

  const normal = makeCanvasTexture(scene, `${prefix}-grime-normal`, size, (ctx) => {
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, size, size);
    drawWrapped(ctx, (a) => `rgba(168,168,168,${a})`, blotches);
    drawWrapped(ctx, (a) => `rgba(190,190,190,${a})`, speckle);
  }, 2);
  heightTextureToNormal(normal, size, 220);
  normal.level = 0.22;

  return { roughness, normal };
}

function applyGrime(mat: PBRMaterial, maps: { roughness: DynamicTexture; normal: DynamicTexture }): void {
  mat.metallicTexture = maps.roughness;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.useMetallnessFromMetallicTextureBlue = false;
  // Bump strength lives on the shared texture, not the material, so all grime
  // users share one level (set in createGrimeMaps) instead of overwriting it.
  mat.bumpTexture = maps.normal;
}

/**
 * Painted-steel wheel face: ventilation holes, hub ring and lug seats drawn
 * radially. Cylinder cap UVs map the circular face into the texture, so this
 * reads as a real Himalayan truck/bus steel rim instead of a blank disc.
 * (The cylinder's side wall samples the texture edge and is hidden by the tyre.)
 */
function createRimFaceMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const drawFace = (ctx: CanvasRenderingContext2D, palette: {
    base: string; ring: string; hole: string; hub: string; lug: string;
  }) => {
    const c = size / 2;
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = palette.ring;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.98, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.base;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.86, 0, Math.PI * 2);
    ctx.fill();
    // Ventilation holes
    ctx.fillStyle = palette.hole;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * c * 0.62, c + Math.sin(a) * c * 0.62, c * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hub + lug seats
    ctx.fillStyle = palette.hub;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.lug;
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * c * 0.24, c + Math.sin(a) * c * 0.24, c * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-rim-face`, size, (ctx) => {
    drawFace(ctx, {
      base: '#8d99a6', ring: '#aeb9c4', hole: '#14181d', hub: '#7c8794', lug: '#3a424c',
    });
    // Dust wash over the painted steel
    const rng = seededRng(0x71e5);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(122,102,78,${0.05 + rng() * 0.16})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const normal = makeCanvasTexture(scene, `${prefix}-rim-normal`, size, (ctx) => {
    drawFace(ctx, {
      base: 'rgb(140,140,140)', ring: 'rgb(170,170,170)', hole: 'rgb(40,40,40)',
      hub: 'rgb(185,185,185)', lug: 'rgb(70,70,70)',
    });
  });
  heightTextureToNormal(normal, size, 110);
  return { albedo, normal };
}

/** Wooden cargo crate planks with grain, gaps and nail heads. */
function createCrateMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const planks = 4;
  const drawPlanks = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0xc4a7e);
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const tone = 0.88 + rng() * 0.24;
      ctx.fillStyle = heightOnly
        ? `rgb(${Math.round(140 * tone)},${Math.round(140 * tone)},${Math.round(140 * tone)})`
        : `rgb(${Math.round(146 * tone)},${Math.round(102 * tone)},${Math.round(62 * tone)})`;
      ctx.fillRect(0, p * ph, size, ph);
      // Grain streaks
      for (let gLine = 0; gLine < 26; gLine++) {
        const gy = p * ph + rng() * ph;
        ctx.strokeStyle = heightOnly
          ? `rgba(90,90,90,${0.15 + rng() * 0.3})`
          : `rgba(92,60,32,${0.14 + rng() * 0.3})`;
        ctx.lineWidth = 0.8 + rng() * 1.6;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(size * 0.33, gy + (rng() - 0.5) * 5, size * 0.66, gy + (rng() - 0.5) * 5, size, gy);
        ctx.stroke();
      }
      // Plank gap shadow + nails
      ctx.fillStyle = heightOnly ? 'rgb(30,30,30)' : 'rgba(38,24,14,0.9)';
      ctx.fillRect(0, (p + 1) * ph - 2, size, 2);
      ctx.fillStyle = heightOnly ? 'rgb(200,200,200)' : '#4a4f55';
      for (const nx of [14, size - 14]) {
        ctx.beginPath();
        ctx.arc(nx, p * ph + ph / 2, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-crate-wood`, size, (ctx) => drawPlanks(ctx, false));
  const normal = makeCanvasTexture(scene, `${prefix}-crate-normal`, size, (ctx) => drawPlanks(ctx, true));
  heightTextureToNormal(normal, size, 130);
  return { albedo, normal };
}

export function createSharedVehicleMaterials(
  scene: Scene,
  prefix: string,
  primaryHex: string,
  accentHex: string,
): SharedVehicleMaterials {
  const grime = createGrimeMaps(scene, prefix);
  const rim = createRimFaceMaps(scene, prefix);
  const crate = createCrateMaps(scene, prefix);

  // Automotive paint is a dielectric with a clearcoat layer, NOT a metal.
  // The old metallic 0.35/0.28 with no environment texture rendered dark and
  // muddy (metals get almost no diffuse light). Low metallic + clearcoat
  // gives saturated color in shade and a sharp sun/sky highlight on top.
  // Paint color itself is swapped via albedoColor by the animation controller,
  // which composes correctly with the clearcoat and grime maps.
  const primaryMat = createPbrMaterial(scene, `${prefix}-primary`, primaryHex, 0.08, 0.42);
  primaryMat.clearCoat.isEnabled = true;
  primaryMat.clearCoat.intensity = 0.85;
  primaryMat.clearCoat.roughness = 0.14;
  primaryMat.specularIntensity = 1.0;
  applyGrime(primaryMat, grime);

  // Accent panels (bumpers, bed, pillars) are painted steel: more worn,
  // weaker clearcoat, stronger grime bump.
  const accentMat = createPbrMaterial(scene, `${prefix}-accent`, accentHex, 0.12, 0.56);
  accentMat.clearCoat.isEnabled = true;
  accentMat.clearCoat.intensity = 0.45;
  accentMat.clearCoat.roughness = 0.3;
  accentMat.specularIntensity = 0.85;
  applyGrime(accentMat, grime);

  const chassisSteelMat = createPbrMaterial(scene, `${prefix}-chassis`, '#22262e', 0.55, 0.72);
  chassisSteelMat.specularIntensity = 0.55;
  applyGrime(chassisSteelMat, grime);

  // Chrome without an env map goes black except for direct glints; slightly
  // lower metallic + lighter albedo keeps trim readable in shade.
  const chromeMat = createPbrMaterial(scene, `${prefix}-chrome`, '#d7dee8', 0.88, 0.2);
  chromeMat.specularIntensity = 1.1;
  chromeMat.environmentIntensity = 1.0;

  const darkSteelMat = createPbrMaterial(scene, `${prefix}-dark-steel`, '#2e343e', 0.6, 0.58);
  darkSteelMat.specularIntensity = 0.7;
  applyGrime(darkSteelMat, grime);

  const rubberMat = createPbrMaterial(scene, `${prefix}-rubber`, '#1a1c1f', 0.0, 0.94);
  rubberMat.specularIntensity = 0.3;
  applyGrime(rubberMat, grime);

  // Tyres pick up pale road dust in the tread; a lighter, browner rubber with
  // stronger bump reads as used off-road rubber instead of fresh showroom black.
  const tyreMat = createPbrMaterial(scene, `${prefix}-tyre`, '#23211e', 0.0, 0.96);
  tyreMat.specularIntensity = 0.28;
  applyGrime(tyreMat, grime);

  const alloyRimMat = createPbrMaterial(scene, `${prefix}-rim`, '#e8edf2', 0.55, 0.46);
  alloyRimMat.albedoTexture = rim.albedo;
  alloyRimMat.bumpTexture = rim.normal;
  alloyRimMat.bumpTexture.level = 0.55;
  alloyRimMat.specularIntensity = 0.8;
  // Grime roughness variation, but keep the rim-face normal (vent holes)
  // instead of the shared grime bump.
  applyGrime(alloyRimMat, grime);
  alloyRimMat.bumpTexture = rim.normal;
  alloyRimMat.bumpTexture.level = 0.55;

  // Glass: dielectric, near-mirror roughness, strong specular so the
  // windshield catches sky/sun streaks; slight blue-green automotive tint.
  const glassMat = createPbrMaterial(scene, `${prefix}-glass`, '#2b4356', 0.0, 0.06, 0.4);
  glassMat.specularIntensity = 1.25;
  glassMat.environmentIntensity = 1.0;
  glassMat.clearCoat.isEnabled = true;
  glassMat.clearCoat.intensity = 0.6;
  glassMat.clearCoat.roughness = 0.05;

  const interiorTrimMat = createPbrMaterial(scene, `${prefix}-interior`, '#1d2129', 0.05, 0.86);
  interiorTrimMat.specularIntensity = 0.35;
  applyGrime(interiorTrimMat, grime);

  const seatFabricMat = createPbrMaterial(scene, `${prefix}-seat`, '#2e3542', 0.0, 0.94);
  seatFabricMat.specularIntensity = 0.25;
  seatFabricMat.sheen.isEnabled = true;
  seatFabricMat.sheen.intensity = 0.4;
  seatFabricMat.sheen.color = new Color3(0.36, 0.42, 0.51);
  seatFabricMat.sheen.roughness = 0.55;
  applyGrime(seatFabricMat, grime);

  const crateWoodMat = createPbrMaterial(scene, `${prefix}-crate`, '#ffffff', 0.0, 0.86);
  crateWoodMat.albedoTexture = crate.albedo;
  crateWoodMat.bumpTexture = crate.normal;
  crateWoodMat.bumpTexture.level = 0.5;
  crateWoodMat.specularIntensity = 0.3;

  return {
    primaryMat,
    accentMat,
    chassisSteelMat,
    chromeMat,
    darkSteelMat,
    rubberMat,
    tyreMat,
    alloyRimMat,
    glassMat,
    interiorTrimMat,
    seatFabricMat,
    crateWoodMat,
    headlightMat: createEmissiveMaterial(
      scene,
      `${prefix}-headlight`,
      new Color3(0.95, 0.95, 0.88),
      new Color3(0.25, 0.25, 0.22),
    ),
    brakeMat: createEmissiveMaterial(
      scene,
      `${prefix}-brake`,
      new Color3(0.65, 0.08, 0.08),
      new Color3(0.18, 0.02, 0.02),
    ),
    reverseMat: createEmissiveMaterial(
      scene,
      `${prefix}-reverse`,
      new Color3(0.85, 0.88, 0.92),
      new Color3(0.05, 0.05, 0.05),
    ),
    leftSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-left`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    rightSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-right`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    markerMat: createEmissiveMaterial(
      scene,
      `${prefix}-marker`,
      new Color3(0.96, 0.62, 0.08),
      new Color3(0.55, 0.32, 0.04),
    ),
  };
}

export function registerDeformableMesh(
  mesh: Mesh,
  id: string,
  component: DamageComponentId,
  outList: DeformablePart[],
  bendSensitivity = 0.25,
): void {
  mesh.markVerticesDataAsUpdatable(VertexBuffer.PositionKind, true);
  const rawPos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!rawPos) return;
  const snapshot = new Float32Array(rawPos);
  outList.push({
    id,
    mesh,
    originalPositions: snapshot,
    originalLocalPos: mesh.position.clone(),
    originalLocalRot: mesh.rotation.clone(),
    bendSensitivity,
    associatedComponent: component,
  });
}

export function createDetailedWheelAssembly(
  scene: Scene,
  prefix: string,
  axleIndex: number,
  axle: AxleSpec,
  side: 'left' | 'right',
  chassisRoot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): WheelAssembly {
  const sideSign = side === 'left' ? -1 : 1;
  const halfTrack = axle.trackWidthM * 0.5;
  const hubY = axle.wheelRadiusM;
  const baseLocalPos = new Vector3(sideSign * halfTrack, hubY, axle.zOffsetM);

  const suspensionArmPivot = new TransformNode(`${prefix}-susp-a${axleIndex}-${side}`, scene);
  suspensionArmPivot.parent = chassisRoot;
  suspensionArmPivot.position.set(sideSign * (halfTrack - 0.32), hubY + 0.24, axle.zOffsetM);

  // Suspension strut & control arm
  const arm = CreateBox(
    `${prefix}-susp-arm-a${axleIndex}-${side}`,
    { width: 0.34, height: 0.07, depth: 0.1 },
    scene,
  );
  arm.parent = suspensionArmPivot;
  arm.position.set(sideSign * 0.16, -0.14, 0);
  arm.rotation.z = sideSign * -0.28;
  arm.material = mats.darkSteelMat;
  allMeshes.push(arm);

  const shock = CreateCylinder(
    `${prefix}-shock-a${axleIndex}-${side}`,
    { height: axle.suspensionRestLengthM * 0.95, diameter: 0.085, tessellation: 10 },
    scene,
  );
  shock.parent = suspensionArmPivot;
  shock.position.set(sideSign * 0.08, 0.02, 0.09);
  shock.rotation.z = sideSign * 0.14;
  shock.material = mats.accentMat;
  allMeshes.push(shock);

  const steerPivot = new TransformNode(`${prefix}-steer-a${axleIndex}-${side}`, scene);
  steerPivot.parent = chassisRoot;
  steerPivot.position.copyFrom(baseLocalPos);

  const wheelSpinPivot = new TransformNode(`${prefix}-spin-a${axleIndex}-${side}`, scene);
  wheelSpinPivot.parent = steerPivot;

  const wheelMeshes: Mesh[] = [];
  const tireCount = axle.dualTires ? 2 : 1;
  const singleTireWidth = axle.dualTires ? axle.wheelWidthM * 0.46 : axle.wheelWidthM;
  const dualGap = axle.dualTires ? singleTireWidth * 0.56 : 0;

  // Brake drum
  const drum = CreateCylinder(
    `${prefix}-drum-a${axleIndex}-${side}`,
    {
      height: singleTireWidth * 0.65,
      diameter: axle.wheelRadiusM * 1.05,
      tessellation: 14,
    },
    scene,
  );
  drum.parent = wheelSpinPivot;
  drum.rotation.z = Math.PI / 2;
  drum.position.x = -sideSign * (singleTireWidth * 0.28);
  drum.material = mats.darkSteelMat;
  wheelMeshes.push(drum);
  allMeshes.push(drum);

  for (let t = 0; t < tireCount; t++) {
    const xOff =
      tireCount === 1 ? 0 : sideSign * (t === 0 ? -dualGap : dualGap);

    const tire = CreateCylinder(
      `${prefix}-tire-a${axleIndex}-${side}-${t}`,
      {
        height: singleTireWidth,
        diameter: axle.wheelRadiusM * 1.94,
        tessellation: 20,
      },
      scene,
    );
    tire.parent = wheelSpinPivot;
    tire.rotation.z = Math.PI / 2;
    tire.position.x = xOff;
    tire.material = mats.tyreMat;
    wheelMeshes.push(tire);
    allMeshes.push(tire);

    // Sculpted deep-lug off-road tread blocks around circumference
    const lugCount = 12;
    for (let l = 0; l < lugCount; l++) {
      const ang = (l / lugCount) * Math.PI * 2;
      const tread = CreateBox(
        `${prefix}-tread-a${axleIndex}-${side}-${t}-${l}`,
        {
          width: singleTireWidth * 0.88,
          height: 0.045,
          depth: 0.11,
        },
        scene,
      );
      tread.parent = wheelSpinPivot;
      tread.position.set(
        xOff,
        Math.cos(ang) * (axle.wheelRadiusM - 0.015),
        Math.sin(ang) * (axle.wheelRadiusM - 0.015),
      );
      tread.rotation.x = -ang;
      tread.material = mats.tyreMat;
      wheelMeshes.push(tread);
      allMeshes.push(tread);
    }

    // Rim + hubcap on outer tire
    if (t === tireCount - 1) {
      // Raised sidewall ring: catches a highlight line that separates tyre
      // from rim at distance (visual only, inside the existing tyre envelope).
      const sidewallRing = CreateTorus(
        `${prefix}-sidewall-ring-a${axleIndex}-${side}`,
        { diameter: axle.wheelRadiusM * 1.62, thickness: 0.022, tessellation: 28 },
        scene,
      );
      sidewallRing.parent = wheelSpinPivot;
      sidewallRing.rotation.y = Math.PI / 2;
      sidewallRing.position.x = xOff + sideSign * (singleTireWidth * 0.5 - 0.012);
      sidewallRing.material = mats.rubberMat;
      wheelMeshes.push(sidewallRing);
      allMeshes.push(sidewallRing);

      const rim = CreateCylinder(
        `${prefix}-rim-a${axleIndex}-${side}`,
        {
          height: singleTireWidth * 0.55,
          diameter: axle.wheelRadiusM * 1.12,
          tessellation: 16,
        },
        scene,
      );
      rim.parent = wheelSpinPivot;
      rim.rotation.z = Math.PI / 2;
      rim.position.x = xOff + sideSign * (singleTireWidth * 0.25);
      rim.material = mats.alloyRimMat;
      wheelMeshes.push(rim);
      allMeshes.push(rim);

      const hub = CreateCylinder(
        `${prefix}-hub-a${axleIndex}-${side}`,
        {
          height: 0.09,
          diameter: axle.wheelRadiusM * 0.42,
          tessellation: 12,
        },
        scene,
      );
      hub.parent = wheelSpinPivot;
      hub.rotation.z = Math.PI / 2;
      hub.position.x = xOff + sideSign * (singleTireWidth * 0.48);
      hub.material = mats.chromeMat;
      wheelMeshes.push(hub);
      allMeshes.push(hub);

      const lugBoltCount = 8;
      for (let b = 0; b < lugBoltCount; b++) {
        const bAng = (b / lugBoltCount) * Math.PI * 2;
        const lug = CreateCylinder(
          `${prefix}-lug-a${axleIndex}-${side}-${b}`,
          { height: 0.04, diameter: 0.032, tessellation: 6 },
          scene,
        );
        lug.parent = wheelSpinPivot;
        lug.rotation.z = Math.PI / 2;
        lug.position.set(
          xOff + sideSign * (singleTireWidth * 0.49),
          Math.cos(bAng) * (axle.wheelRadiusM * 0.36),
          Math.sin(bAng) * (axle.wheelRadiusM * 0.36),
        );
        lug.material = mats.chromeMat;
        wheelMeshes.push(lug);
        allMeshes.push(lug);
      }
    }
  }

  return {
    axleIndex,
    side,
    isSteerable: axle.steerable,
    isDriven: axle.driven,
    dualTires: axle.dualTires,
    wheelRadiusM: axle.wheelRadiusM,
    suspensionRestLengthM: axle.suspensionRestLengthM,
    baseLocalPos,
    suspensionArmPivot,
    steerPivot,
    wheelSpinPivot,
    wheelMeshes,
  };
}

export function createDashboardWithNeedles(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  maxSpeedKmh: number,
  redlineRpm: number,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): DashboardGauges {
  const binnacle = CreateBox(
    `${prefix}-dash-binnacle`,
    { width: 0.68, height: 0.22, depth: 0.22 },
    scene,
  );
  binnacle.parent = parent;
  binnacle.position.set(0, 0.02, 0.06);
  binnacle.material = mats.interiorTrimMat;
  allMeshes.push(binnacle);

  const visor = CreateBox(
    `${prefix}-dash-visor`,
    { width: 0.7, height: 0.03, depth: 0.26 },
    scene,
  );
  visor.parent = parent;
  visor.position.set(0, 0.135, 0.04);
  visor.material = mats.interiorTrimMat;
  allMeshes.push(visor);

  const dashFaceTexture = new DynamicTexture(
    `${prefix}-dash-tex`,
    { width: 512, height: 192 },
    scene,
    true,
  );
  const ctx = dashFaceTexture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#0d1016';
  ctx.fillRect(0, 0, 512, 192);

  const drawDial = (cx: number, cy: number, r: number, label: string, redZoneStart = 1.0) => {
    // Recessed dial face: radial falloff + bezel ring instead of flat black.
    const face = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.15, cx, cy, r * 1.08);
    face.addColorStop(0, '#1c2431');
    face.addColorStop(0.75, '#11161f');
    face.addColorStop(1, '#090c11');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    if (redZoneStart < 1.0) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 3, Math.PI * (0.75 + 1.5 * redZoneStart), Math.PI * 2.25);
      ctx.stroke();
    }

    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.strokeStyle = i >= 7 && redZoneStart < 1 ? '#f87171' : '#f59e0b';
      ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.55);
  };

  drawDial(115, 98, 66, `KM/H ${maxSpeedKmh}`);
  drawDial(265, 98, 66, `RPM ${Math.round(redlineRpm / 100)}x`, 0.8);
  drawDial(388, 72, 38, 'AIR PSI');
  drawDial(462, 122, 38, 'FUEL');
  dashFaceTexture.update();

  const dashFaceMat = new StandardMaterial(`${prefix}-dash-face-mat`, scene);
  dashFaceMat.diffuseTexture = dashFaceTexture;
  dashFaceMat.emissiveTexture = dashFaceTexture;
  dashFaceMat.emissiveColor = new Color3(0.85, 0.85, 0.85);
  dashFaceMat.disableLighting = true;

  const facePlane = CreatePlane(
    `${prefix}-dash-face`,
    { width: 0.62, height: 0.18 },
    scene,
  );
  facePlane.parent = parent;
  facePlane.position.set(0, 0.025, -0.055);
  // Face toward driver (-Z)
  facePlane.rotation.y = Math.PI;
  facePlane.material = dashFaceMat;
  allMeshes.push(facePlane);

  const needleMat = createEmissiveMaterial(
    scene,
    `${prefix}-needle-mat`,
    new Color3(0.98, 0.45, 0.08),
    new Color3(0.95, 0.35, 0.05),
  );

  const makeNeedle = (id: string, x: number, y: number, len: number): TransformNode => {
    const pivot = new TransformNode(`${prefix}-needle-${id}`, scene);
    pivot.parent = parent;
    pivot.position.set(x, y, -0.062);

    const bar = CreateBox(
      `${prefix}-needle-bar-${id}`,
      { width: 0.008, height: len, depth: 0.006 },
      scene,
    );
    bar.parent = pivot;
    bar.position.set(0, len * 0.42, 0);
    bar.material = needleMat;
    allMeshes.push(bar);
    return pivot;
  };

  // Plane width 0.62 maps x in [-0.31, +0.31] when facing -Z (left on screen = -x from driver POV)
  const speedNeedle = makeNeedle('speed', -0.17, 0.02, 0.058);
  const rpmNeedle = makeNeedle('rpm', 0.012, 0.02, 0.058);
  const airPsiNeedle = makeNeedle('air', 0.16, 0.048, 0.034);
  const fuelNeedle = makeNeedle('fuel', 0.245, -0.002, 0.034);

  const warningLampMat = createEmissiveMaterial(
    scene,
    `${prefix}-warn-lamp`,
    new Color3(0.3, 0.05, 0.05),
    new Color3(0.05, 0.0, 0.0),
  );
  const warningLampMesh = CreateBox(
    `${prefix}-warn-lamp-mesh`,
    { width: 0.032, height: 0.018, depth: 0.01 },
    scene,
  );
  warningLampMesh.parent = parent;
  warningLampMesh.position.set(-0.08, 0.085, -0.06);
  warningLampMesh.material = warningLampMat;
  allMeshes.push(warningLampMesh);

  return {
    speedNeedle,
    rpmNeedle,
    airPsiNeedle,
    fuelNeedle,
    warningLampMesh,
    warningLampMat,
    dashFaceMat,
    dashFaceTexture,
  };
}

export function createSteeringWheelAssembly(
  scene: Scene,
  prefix: string,
  columnPivot: TransformNode,
  wheelPivot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const column = CreateCylinder(
    `${prefix}-steer-col`,
    { height: 0.46, diameter: 0.065, tessellation: 10 },
    scene,
  );
  column.parent = columnPivot;
  column.position.set(0, -0.18, 0);
  column.material = mats.darkSteelMat;
  allMeshes.push(column);

  const rim = CreateTorus(
    `${prefix}-steer-rim`,
    { diameter: 0.42, thickness: 0.034, tessellation: 20 },
    scene,
  );
  rim.parent = wheelPivot;
  rim.material = mats.rubberMat;
  allMeshes.push(rim);

  const hub = CreateCylinder(
    `${prefix}-steer-hub`,
    { height: 0.05, diameter: 0.11, tessellation: 12 },
    scene,
  );
  hub.parent = wheelPivot;
  hub.material = mats.interiorTrimMat;
  allMeshes.push(hub);

  const spokeAngles = [Math.PI * 0.5, Math.PI * 1.18, Math.PI * 1.82];
  for (let i = 0; i < spokeAngles.length; i++) {
    const a = spokeAngles[i];
    const spoke = CreateBox(
      `${prefix}-steer-spoke-${i}`,
      { width: 0.03, height: 0.022, depth: 0.19 },
      scene,
    );
    spoke.parent = wheelPivot;
    spoke.position.set(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
    spoke.rotation.y = -a + Math.PI / 2;
    spoke.material = mats.accentMat;
    allMeshes.push(spoke);
  }
}

export function createDriverSeatAssembly(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const ped = CreateBox(`${prefix}-seat-ped`, { width: 0.34, height: 0.24, depth: 0.36 }, scene);
  ped.parent = parent;
  ped.position.set(0, 0.12, 0);
  ped.material = mats.darkSteelMat;
  allMeshes.push(ped);

  const cushion = CreateBox(`${prefix}-seat-cush`, { width: 0.48, height: 0.11, depth: 0.48 }, scene);
  cushion.parent = parent;
  cushion.position.set(0, 0.28, 0.02);
  cushion.material = mats.seatFabricMat;
  allMeshes.push(cushion);

  const back = CreateBox(`${prefix}-seat-back`, { width: 0.46, height: 0.62, depth: 0.1 }, scene);
  back.parent = parent;
  back.position.set(0, 0.6, -0.2);
  back.rotation.x = -0.14;
  back.material = mats.seatFabricMat;
  allMeshes.push(back);

  const headrest = CreateBox(`${prefix}-seat-head`, { width: 0.24, height: 0.18, depth: 0.08 }, scene);
  headrest.parent = parent;
  headrest.position.set(0, 0.96, -0.25);
  headrest.material = mats.seatFabricMat;
  allMeshes.push(headrest);
}

export function createMirrorUnit(
  scene: Scene,
  prefix: string,
  id: 'left' | 'right' | 'interior',
  parent: TransformNode,
  pos: Vector3,
  yawRad: number,
  width: number,
  height: number,
  withBracket: boolean,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): MirrorUnit {
  const pivot = new TransformNode(`${prefix}-mirror-piv-${id}`, scene);
  pivot.parent = parent;
  pivot.position.copyFrom(pos);
  pivot.rotation.y = yawRad;

  if (withBracket) {
    const sideSign = id === 'left' ? 1 : -1;
    const arm = CreateCylinder(
      `${prefix}-mirror-arm-${id}`,
      { height: 0.26, diameter: 0.026, tessellation: 8 },
      scene,
    );
    arm.parent = pivot;
    arm.rotation.z = Math.PI / 2;
    arm.position.set(sideSign * 0.12, 0.05, 0.02);
    arm.material = mats.darkSteelMat;
    allMeshes.push(arm);
  }

  const housing = CreateBox(
    `${prefix}-mirror-housing-${id}`,
    { width: width + 0.03, height: height + 0.03, depth: 0.045 },
    scene,
  );
  housing.parent = pivot;
  housing.material = mats.darkSteelMat;
  allMeshes.push(housing);

  // Fallback when RTT mirrors are off: near-mirror metal goes black without an
  // environment texture, so keep albedo bright enough to read as glass.
  const reflectiveMaterial = createPbrMaterial(
    scene,
    `${prefix}-mirror-glass-${id}`,
    '#c9d4e0',
    0.9,
    0.08,
  );
  reflectiveMaterial.specularIntensity = 1.15;

  const rttMaterial = new StandardMaterial(`${prefix}-mirror-rtt-mat-${id}`, scene);
  rttMaterial.disableLighting = true;
  rttMaterial.emissiveColor = new Color3(1, 1, 1);

  const mirrorPane = CreatePlane(
    `${prefix}-mirror-pane-${id}`,
    { width, height },
    scene,
  );
  mirrorPane.parent = pivot;
  mirrorPane.position.set(0, 0, -0.024);
  // Mirror faces rearward (-Z) toward driver; uScale=-1 flips reflection horizontally
  mirrorPane.rotation.y = Math.PI;
  mirrorPane.scaling.x = -1;
  mirrorPane.material = reflectiveMaterial;
  allMeshes.push(mirrorPane);

  const cameraAnchor = new TransformNode(`${prefix}-mirror-cam-${id}`, scene);
  cameraAnchor.parent = pivot;
  cameraAnchor.position.set(0, 0, -0.05);

  const lookTarget = new TransformNode(`${prefix}-mirror-target-${id}`, scene);
  lookTarget.parent = pivot;
  lookTarget.position.set(id === 'left' ? -0.45 : id === 'right' ? 0.45 : 0, -0.15, -14);

  return {
    id,
    mesh: mirrorPane,
    cameraAnchor,
    lookTarget,
    renderTarget: null,
    reflectiveMaterial,
    rttMaterial,
    currentWidth: 0,
    currentHeight: 0,
  };
}

export function createWindshieldCrackOverlay(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  width: number,
  height: number,
  pos: Vector3,
  tiltX: number,
  allMeshes: Mesh[],
): WindshieldCrackOverlay {
  const tex = new DynamicTexture(
    `${prefix}-crack-tex`,
    { width: 512, height: 256 },
    scene,
    true,
  );
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 512, 256);
  tex.update();

  const mat = new StandardMaterial(`${prefix}-crack-mat`, scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = new Color3(0.85, 0.9, 0.95);
  mat.disableLighting = true;
  mat.backFaceCulling = false;

  const plane = CreatePlane(`${prefix}-windshield-crack`, { width, height }, scene);
  plane.parent = parent;
  plane.position.copyFrom(pos);
  plane.rotation.x = tiltX;
  plane.material = mat;
  plane.isPickable = false;
  allMeshes.push(plane);

  return {
    mesh: plane,
    texture: tex,
    material: mat,
    lastCrackLevel: 0,
  };
}

/**
 * Small canvas-texture sign plate (registration plate, destination board).
 * Original fictional text only. Visual-only mesh: caller positions it flush
 * on an existing panel; it must not extend the vehicle envelope.
 */
export function createTextPlate(
  scene: Scene,
  prefix: string,
  id: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  selfLit = false,
): Mesh {
  const texW = 512;
  const texH = Math.max(64, Math.round((512 * height) / width));
  const tex = new DynamicTexture(`${prefix}-${id}-tex`, { width: texW, height: texH }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (ctx) draw(ctx, texW, texH);
  tex.update(true);
  tex.anisotropicFilteringLevel = 4;

  const mat = new StandardMaterial(`${prefix}-${id}-mat`, scene);
  mat.diffuseTexture = tex;
  mat.emissiveTexture = tex;
  mat.emissiveColor = selfLit ? new Color3(1, 1, 1) : new Color3(0.42, 0.42, 0.42);
  mat.specularColor = new Color3(0.12, 0.12, 0.12);
  mat.disableLighting = selfLit;

  const plate = CreatePlane(`${prefix}-${id}`, { width, height }, scene);
  plate.material = mat;
  plate.isPickable = false;
  return plate;
}

export function createHeadlightSpotlight(
  scene: Scene,
  name: string,
  parent: TransformNode,
  localPos: Vector3,
): SpotLight {
  const spot = new SpotLight(
    name,
    localPos,
    new Vector3(0, -0.09, 1).normalize(),
    Math.PI * 0.3,
    1.6,
    scene,
  );
  spot.parent = parent;
  spot.range = 85;
  spot.intensity = 0;
  spot.diffuse = new Color3(1.0, 0.95, 0.84);
  return spot;
}
