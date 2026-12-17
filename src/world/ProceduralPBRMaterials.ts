import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Tileable value noise: lattice coordinates wrap at `cells`, so the result is
 * perfectly periodic over u/v in [0, 1]. The previous generator fed raw
 * `fbm2D(u * k, v * k)` (non-periodic) into gravel/grass, which left a visible
 * seam every texture repeat (~8 m on terrain) and relied on per-pixel white
 * noise for detail, which sparkles/aliases at grazing angles.
 */
function tileableValueNoise(u: number, v: number, cells: number): number {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (i: number) => ((i % cells) + cells) % cells;
  const a = hash2(wrap(ix), wrap(iy));
  const b = hash2(wrap(ix + 1), wrap(iy));
  const c = hash2(wrap(ix), wrap(iy + 1));
  const d = hash2(wrap(ix + 1), wrap(iy + 1));
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Tileable fbm in roughly [-0.95, 0.95]. Cell count doubles per octave, staying integral. */
function tileableFbm(u: number, v: number, cells: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let c = cells;
  for (let i = 0; i < octaves; i++) {
    sum += (tileableValueNoise(u, v, c) * 2 - 1) * amp;
    amp *= 0.48;
    c *= 2;
  }
  return sum;
}

/** Converts a grayscale height field (red channel) into a tangent-space normal map in place. */
function heightToNormalMap(img: ImageData, size: number, strengthZ = 128): void {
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
}

interface TextureTriple {
  albedo: DynamicTexture;
  bump: DynamicTexture;
  roughness: DynamicTexture;
}

export type SurfaceMaterialKey = 'schistRock' | 'gravel' | 'wetMud' | 'alpineGrass';

/**
 * Generates 512x512 procedural DynamicTexture PBR materials (albedo, normal,
 * roughness) for Himalayan schist rock, gravel, wet mud, alpine grass, animated
 * shallow water crossings, foliage, and boulders, with real-time dynamic
 * wet-roughness updates.
 *
 * Notes for maintainers:
 * - Albedo textures average ~0.76 luminance on purpose: terrain vertex colors
 *   multiply the terrain material, so a mid-grey texture would double-darken.
 * - Effective roughness = material.roughness x roughness-texture green channel,
 *   so texture values and material factors below are tuned as a product.
 * - Texture triples are shared between materials (e.g. schist + boulder), and
 *   bump strength lives on the texture (`texture.level`), so materials sharing
 *   a triple must agree on bump level; the last buildPbrMaterial call wins.
 */
export class ProceduralPBRMaterials {
  public readonly terrainMaterial: PBRMaterial;
  public readonly schistRockMaterial: PBRMaterial;
  public readonly gravelMaterial: PBRMaterial;
  public readonly wetMudMaterial: PBRMaterial;
  public readonly alpineGrassMaterial: PBRMaterial;
  public readonly waterCrossingMaterial: PBRMaterial;
  public readonly pineTrunkMaterial: PBRMaterial;
  public readonly pineFoliageMaterial: PBRMaterial;
  public readonly shrubMaterial: PBRMaterial;
  public readonly boulderMaterial: PBRMaterial;

  private readonly textures: Texture[] = [];
  private readonly materials: PBRMaterial[] = [];
  private readonly waterAlbedo: DynamicTexture;
  private readonly waterBump: DynamicTexture;
  private wetness = 0;

  constructor(scene: Scene) {
    const texSize = 512;

    const schistTex = this.createSurfaceTextureTriple(scene, 'schistRock', texSize, 26, 26);
    const gravelTex = this.createSurfaceTextureTriple(scene, 'gravel', texSize, 18, 18);
    const mudTex = this.createSurfaceTextureTriple(scene, 'wetMud', texSize, 16, 16);
    const grassTex = this.createSurfaceTextureTriple(scene, 'alpineGrass', texSize, 20, 20);

    // Master terrain material: combines vertex color splatting (road gravel/mud/rock/ford vs cliff/alpine)
    // with high-frequency gravel aggregate detail. One texture for every surface
    // is a known limitation (see report): vertex colors carry the surface identity.
    this.terrainMaterial = this.buildPbrMaterial(
      scene,
      'mat-himalayan-terrain',
      gravelTex,
      new Color3(0.96, 0.96, 0.96),
      0.9,
      0.5,
      0.45,
    );

    this.schistRockMaterial = this.buildPbrMaterial(
      scene,
      'mat-schist-rock',
      schistTex,
      new Color3(0.47, 0.45, 0.42),
      0.9,
      0.6,
      0.4,
    );

    this.gravelMaterial = this.buildPbrMaterial(
      scene,
      'mat-road-gravel',
      gravelTex,
      new Color3(0.56, 0.52, 0.46),
      0.88,
      0.5,
      0.45,
    );

    // Roughness factor raised vs. the old 0.48: the mud roughness texture already
    // averages ~0.59 (ruts ~0.35), so 0.48 made the whole surface mirror-glossy.
    this.wetMudMaterial = this.buildPbrMaterial(
      scene,
      'mat-road-wet-mud',
      mudTex,
      new Color3(0.36, 0.27, 0.19),
      0.8,
      0.45,
      0.7,
    );

    this.alpineGrassMaterial = this.buildPbrMaterial(
      scene,
      'mat-alpine-grass',
      grassTex,
      new Color3(0.38, 0.44, 0.28),
      0.92,
      0.4,
      0.3,
    );

    // Animated shallow water-crossing stream material. Water is a dielectric:
    // metallic 0 + low roughness + full specular gives sun glint without an env map.
    const waterTextures = this.createWaterCrossingTextures(scene, texSize);
    this.waterAlbedo = waterTextures.albedo;
    this.waterBump = waterTextures.bump;

    this.waterCrossingMaterial = new PBRMaterial('mat-water-crossing', scene);
    this.waterCrossingMaterial.albedoTexture = this.waterAlbedo;
    this.waterCrossingMaterial.bumpTexture = this.waterBump;
    this.waterCrossingMaterial.bumpTexture.level = 0.8;
    this.waterCrossingMaterial.albedoColor = new Color3(0.72, 0.88, 0.94);
    this.waterCrossingMaterial.metallic = 0.0;
    this.waterCrossingMaterial.roughness = 0.1;
    this.waterCrossingMaterial.specularIntensity = 1.1;
    this.waterCrossingMaterial.alpha = 0.74;
    this.waterCrossingMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.waterCrossingMaterial.backFaceCulling = false;
    this.materials.push(this.waterCrossingMaterial);

    // Vegetation & boulder PBR materials for ThinInstances and Rockfalls.
    // Per-instance color variation is applied in TerrainChunkBuilder; a soft
    // sheen lobe fakes the bright rim real conifer foliage shows against the sun.
    this.pineTrunkMaterial = new PBRMaterial('mat-pine-trunk', scene);
    this.pineTrunkMaterial.albedoColor = new Color3(0.32, 0.23, 0.16);
    this.pineTrunkMaterial.metallic = 0.0;
    this.pineTrunkMaterial.roughness = 0.96;
    this.pineTrunkMaterial.specularIntensity = 0.25;
    this.materials.push(this.pineTrunkMaterial);

    this.pineFoliageMaterial = new PBRMaterial('mat-pine-foliage', scene);
    this.pineFoliageMaterial.albedoColor = new Color3(0.17, 0.3, 0.18);
    this.pineFoliageMaterial.metallic = 0.0;
    this.pineFoliageMaterial.roughness = 0.88;
    this.pineFoliageMaterial.specularIntensity = 0.35;
    this.pineFoliageMaterial.sheen.isEnabled = true;
    this.pineFoliageMaterial.sheen.intensity = 0.45;
    this.pineFoliageMaterial.sheen.color = new Color3(0.35, 0.55, 0.3);
    this.pineFoliageMaterial.sheen.roughness = 0.55;
    this.materials.push(this.pineFoliageMaterial);

    this.shrubMaterial = new PBRMaterial('mat-alpine-shrub', scene);
    this.shrubMaterial.albedoColor = new Color3(0.29, 0.35, 0.19);
    this.shrubMaterial.metallic = 0.0;
    this.shrubMaterial.roughness = 0.9;
    this.shrubMaterial.specularIntensity = 0.3;
    this.shrubMaterial.sheen.isEnabled = true;
    this.shrubMaterial.sheen.intensity = 0.3;
    this.shrubMaterial.sheen.color = new Color3(0.45, 0.52, 0.28);
    this.shrubMaterial.sheen.roughness = 0.6;
    this.materials.push(this.shrubMaterial);

    this.boulderMaterial = this.buildPbrMaterial(
      scene,
      'mat-rockfall-boulder',
      schistTex,
      new Color3(0.44, 0.42, 0.39),
      0.9,
      0.6,
      0.4,
    );
  }

  public getWetness(): number {
    return this.wetness;
  }

  /**
   * Dynamically updates road/terrain wetness [0..1] in response to rain/storm weather:
   * reduces surface roughness, raises specular response, and darkens albedo
   * (wet surfaces absorb more light) for a realistic wet sheen.
   * Called from the weather system potentially every frame, so unchanged
   * values early-out instead of churning material uniforms.
   */
  public setWetness(wetness: number): void {
    const w = clamp(wetness, 0, 1);
    if (Math.abs(w - this.wetness) < 0.002) return;
    this.wetness = w;

    const terrainTone = 0.96 - w * 0.26; // 0.96 -> 0.70
    this.terrainMaterial.roughness = 0.9 - w * 0.52; // 0.90 dry -> 0.38 wet
    this.terrainMaterial.albedoColor.set(terrainTone, terrainTone, terrainTone);
    this.terrainMaterial.specularIntensity = 0.45 + w * 0.55;

    this.gravelMaterial.roughness = 0.88 - w * 0.48;
    const gTone = 1 - w * 0.28;
    this.gravelMaterial.albedoColor.set(0.56 * gTone, 0.52 * gTone, 0.46 * gTone);
    this.gravelMaterial.specularIntensity = 0.45 + w * 0.55;

    this.schistRockMaterial.roughness = 0.9 - w * 0.48;
    const sTone = 1 - w * 0.27;
    this.schistRockMaterial.albedoColor.set(0.47 * sTone, 0.45 * sTone, 0.42 * sTone);
    this.schistRockMaterial.specularIntensity = 0.4 + w * 0.5;

    this.wetMudMaterial.roughness = 0.8 - w * 0.38; // -> 0.42, ruts go near-mirror
    const mTone = 1 - w * 0.3;
    this.wetMudMaterial.albedoColor.set(0.36 * mTone, 0.27 * mTone, 0.19 * mTone);
    this.wetMudMaterial.specularIntensity = 0.7 + w * 0.4;

    this.alpineGrassMaterial.roughness = 0.92 - w * 0.37;
    const grTone = 1 - w * 0.22;
    this.alpineGrassMaterial.albedoColor.set(0.38 * grTone, 0.44 * grTone, 0.28 * grTone);

    this.boulderMaterial.roughness = 0.9 - w * 0.45;
    const bTone = 1 - w * 0.26;
    this.boulderMaterial.albedoColor.set(0.44 * bTone, 0.42 * bTone, 0.39 * bTone);

    // Rain-darkened vegetation (no roughness change: foliage stays matte)
    const vegTone = 1 - w * 0.18;
    this.pineFoliageMaterial.albedoColor.set(0.17 * vegTone, 0.3 * vegTone, 0.18 * vegTone);
    this.shrubMaterial.albedoColor.set(0.29 * vegTone, 0.35 * vegTone, 0.19 * vegTone);
    this.pineTrunkMaterial.albedoColor.set(0.32 * (1 - w * 0.3), 0.23 * (1 - w * 0.3), 0.16 * (1 - w * 0.3));

    this.waterCrossingMaterial.roughness = 0.1 - w * 0.04;
    this.waterCrossingMaterial.alpha = 0.74 + w * 0.1;
  }

  public updateWaterAnimation(dtS: number): void {
    const safeDt = Math.max(0, Math.min(0.2, dtS));
    this.waterAlbedo.uOffset = (this.waterAlbedo.uOffset + safeDt * 0.45) % 1;
    this.waterAlbedo.vOffset = (this.waterAlbedo.vOffset + safeDt * 0.14) % 1;
    this.waterBump.uOffset = (this.waterBump.uOffset + safeDt * 0.52) % 1;
    this.waterBump.vOffset = (this.waterBump.vOffset - safeDt * 0.12) % 1;
  }

  public dispose(): void {
    for (const mat of this.materials) {
      mat.dispose(false, false);
    }
    this.materials.length = 0;

    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
  }

  private buildPbrMaterial(
    scene: Scene,
    name: string,
    tex: TextureTriple,
    albedoColor: Color3,
    roughness: number,
    bumpLevel: number,
    specularIntensity: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex.albedo;
    mat.bumpTexture = tex.bump;
    mat.bumpTexture.level = bumpLevel;
    mat.metallicTexture = tex.roughness;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useMetallnessFromMetallicTextureBlue = false;
    mat.albedoColor = albedoColor;
    mat.metallic = 0.0;
    mat.roughness = roughness;
    mat.specularIntensity = specularIntensity;
    // Ready for an environment texture if/when the sky system provides one;
    // harmless while scene.environmentTexture is unset.
    mat.environmentIntensity = 0.85;
    this.materials.push(mat);
    return mat;
  }

  private createSurfaceTextureTriple(
    scene: Scene,
    kind: SurfaceMaterialKey,
    size: number,
    uScale: number,
    vScale: number,
  ): TextureTriple {
    const albedo = new DynamicTexture(`tex-${kind}-albedo`, { width: size, height: size }, scene, true);
    const bump = new DynamicTexture(`tex-${kind}-bump`, { width: size, height: size }, scene, true);
    const roughness = new DynamicTexture(`tex-${kind}-rough`, { width: size, height: size }, scene, true);

    const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
    const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;
    const rCtx = roughness.getContext() as unknown as CanvasRenderingContext2D | null;

    if (aCtx && bCtx && rCtx) {
      const aImg = aCtx.createImageData(size, size);
      const bImg = bCtx.createImageData(size, size);
      const rImg = rCtx.createImageData(size, size);

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          const idx = (y * size + x) * 4;

          // Multi-scale tileable breakup: macro patches kill the obvious repeat,
          // meso shapes the surface, fine grain is kept subtle to avoid aliasing.
          const macro = tileableFbm(u, v, 3, 3);
          const meso = tileableFbm(u, v, 9, 3);
          const fine = hash2(x, y) - 0.5;

          let rVal = 200;
          let gVal = 200;
          let bVal = 200;
          let bumpVal = 128;
          let roughVal = 215;

          if (kind === 'schistRock') {
            // Wavy sedimentary strata + occasional rust-ochre band + lichen speckle
            const strata = Math.sin((v * 9 + meso * 0.55) * Math.PI * 2) * 0.6 + macro * 0.7;
            const lum = clamp(202 + strata * 26 + fine * 12, 85, 255);
            const rust = Math.pow(Math.max(0, Math.sin((v * 3 + macro * 0.4) * Math.PI * 2)), 3) * 0.4;
            rVal = clamp(lum * (1 + rust * 0.22), 0, 255);
            gVal = clamp(lum * (0.98 - rust * 0.05), 0, 255);
            bVal = clamp(lum * (0.94 - rust * 0.24), 0, 255);
            const lichen = clamp01((tileableFbm(u, v, 14, 2) - 0.42) * 1.6) * 0.45;
            rVal = rVal + (148 - rVal) * lichen;
            gVal = gVal + (162 - gVal) * lichen;
            bVal = bVal + (126 - bVal) * lichen;
            bumpVal = clamp(128 + strata * 56 + meso * 26 + fine * 16, 0, 255);
            // Polished strata faces are a touch smoother than broken rock
            roughVal = clamp(226 - strata * 16 - macro * 12 + fine * 12, 150, 255);
          } else if (kind === 'gravel') {
            const pebble = tileableFbm(u, v, 22, 3);
            let lum = clamp(196 + pebble * 36 + macro * 22 + fine * 18, 90, 255);
            // Dark soil/fines settling between stones
            if (pebble < -0.22) lum *= 0.8;
            const warmCool = meso; // per-patch warm vs cool aggregate
            rVal = clamp(lum * (1 + warmCool * 0.05), 0, 255);
            gVal = clamp(lum * 0.96, 0, 255);
            bVal = clamp(lum * (0.89 - warmCool * 0.06), 0, 255);
            bumpVal = clamp(128 + pebble * 74 + fine * 24, 0, 255);
            // Stone tops worn smoother than the fines between them
            roughVal = clamp(230 - pebble * 28 + fine * 14, 145, 255);
          } else if (kind === 'wetMud') {
            // Twin wheel ruts: darker, lower, and much glossier than the crown.
            // exp() bands vanish at u=0/1, so the texture still tiles in U.
            const rut = Math.exp(-Math.pow((u - 0.32) / 0.1, 2)) + Math.exp(-Math.pow((u - 0.68) / 0.1, 2));
            const swirl = tileableFbm(u, v, 7, 3);
            const dryCrust = clamp01((swirl - 0.12) * 1.7);
            const lum = clamp(170 + swirl * 30 - rut * 36 + fine * 10, 60, 242);
            rVal = clamp(lum * (0.94 + dryCrust * 0.16), 0, 255);
            gVal = clamp(lum * (0.8 + dryCrust * 0.1), 0, 255);
            bVal = clamp(lum * (0.62 + dryCrust * 0.08), 0, 255);
            bumpVal = clamp(128 + swirl * 38 - rut * 42 + fine * 12, 0, 255);
            roughVal = clamp(152 - rut * 64 + dryCrust * 72 + swirl * 14, 46, 242);
          } else {
            // alpineGrass: green tufts with dry straw patches at macro scale
            const tuft = tileableFbm(u, v, 26, 3);
            const dryPatch = clamp01((macro - 0.02) * 1.6) * 0.55;
            const lum = clamp(184 + tuft * 38 + meso * 14 + fine * 14, 75, 248);
            rVal = clamp(lum * (0.8 + dryPatch * 0.3), 0, 255);
            gVal = clamp(lum * (1 - dryPatch * 0.06), 0, 255);
            bVal = clamp(lum * (0.58 + dryPatch * 0.08), 0, 255);
            bumpVal = clamp(128 + tuft * 50 + fine * 20, 0, 255);
            roughVal = clamp(238 + fine * 12, 205, 255);
          }

          aImg.data[idx] = rVal;
          aImg.data[idx + 1] = gVal;
          aImg.data[idx + 2] = bVal;
          aImg.data[idx + 3] = 255;

          bImg.data[idx] = bumpVal;
          bImg.data[idx + 1] = bumpVal;
          bImg.data[idx + 2] = bumpVal;
          bImg.data[idx + 3] = 255;

          rImg.data[idx] = roughVal;
          rImg.data[idx + 1] = roughVal;
          rImg.data[idx + 2] = roughVal;
          rImg.data[idx + 3] = 255;
        }
      }

      // Babylon expects tangent-space normals, not grayscale height values.
      heightToNormalMap(bImg, size);
      aCtx.putImageData(aImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
      rCtx.putImageData(rImg, 0, 0);
    }

    const setup = (tex: DynamicTexture) => {
      tex.update(true);
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = uScale;
      tex.vScale = vScale;
      tex.anisotropicFilteringLevel = 8;
      this.textures.push(tex);
    };

    setup(albedo);
    setup(bump);
    setup(roughness);

    return { albedo, bump, roughness };
  }

  private createWaterCrossingTextures(
    scene: Scene,
    size: number,
  ): { albedo: DynamicTexture; bump: DynamicTexture } {
    const albedo = new DynamicTexture('tex-water-albedo', { width: size, height: size }, scene, true);
    const bump = new DynamicTexture('tex-water-bump', { width: size, height: size }, scene, true);

    const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
    const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;

    if (aCtx && bCtx) {
      const aImg = aCtx.createImageData(size, size);
      const bImg = bCtx.createImageData(size, size);

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          const idx = (y * size + x) * 4;

          // Elongated flow streaks (stretched along U) + foam on ripple crests.
          // All frequencies are integral so the scrolling texture tiles seamlessly.
          const ripple =
            Math.sin((u * 5 + v * 2 + tileableFbm(u, v, 6, 2) * 0.8) * Math.PI * 2) * 0.45 +
            tileableFbm(u, v, 12, 3) * 0.55;
          const foam = clamp01((ripple - 0.38) * 2.4);
          const deep = clamp01((0.1 - ripple) * 1.4);

          aImg.data[idx] = clamp(Math.round(102 - deep * 34 + foam * 128), 0, 255);
          aImg.data[idx + 1] = clamp(Math.round(156 - deep * 40 + foam * 88), 0, 255);
          aImg.data[idx + 2] = clamp(Math.round(182 - deep * 34 + foam * 66), 0, 255);
          aImg.data[idx + 3] = 255;

          const bv = clamp(Math.round(128 + ripple * 88), 0, 255);
          bImg.data[idx] = bv;
          bImg.data[idx + 1] = bv;
          bImg.data[idx + 2] = bv;
          bImg.data[idx + 3] = 255;
        }
      }

      // The old water bump was raw grayscale height fed to a normal-map slot,
      // which lit as a constant sideways tilt. Convert like the surface maps.
      heightToNormalMap(bImg, size, 92);
      aCtx.putImageData(aImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
    }

    for (const tex of [albedo, bump]) {
      tex.update(true);
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 3;
      tex.vScale = 4;
      tex.anisotropicFilteringLevel = 4;
      this.textures.push(tex);
    }

    return { albedo, bump };
  }
}
