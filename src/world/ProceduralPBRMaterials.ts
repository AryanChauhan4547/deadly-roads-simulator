import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { fbm2D } from './MountainHeightField.ts';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

interface TextureTriple {
  albedo: DynamicTexture;
  bump: DynamicTexture;
  roughness: DynamicTexture;
}

export type SurfaceMaterialKey = 'schistRock' | 'gravel' | 'wetMud' | 'alpineGrass';

/**
 * Generates 512x512 procedural DynamicTexture PBR materials (albedo, bump, roughness)
 * for Himalayan schist rock, gravel, wet mud, alpine grass, animated shallow water crossings,
 * foliage, and boulders, with real-time dynamic wet-roughness updates.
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
    // with high-frequency 512x512 schist rock strata & aggregate detail
    this.terrainMaterial = this.buildPbrMaterial(
      scene,
      'mat-himalayan-terrain',
      gravelTex,
      new Color3(0.96, 0.96, 0.96),
      0.88,
      0.45,
    );

    this.schistRockMaterial = this.buildPbrMaterial(
      scene,
      'mat-schist-rock',
      schistTex,
      new Color3(0.46, 0.45, 0.43),
      0.88,
      0.55,
    );

    this.gravelMaterial = this.buildPbrMaterial(
      scene,
      'mat-road-gravel',
      gravelTex,
      new Color3(0.55, 0.51, 0.45),
      0.86,
      0.45,
    );

    this.wetMudMaterial = this.buildPbrMaterial(
      scene,
      'mat-road-wet-mud',
      mudTex,
      new Color3(0.38, 0.28, 0.2),
      0.48,
      0.4,
    );

    this.alpineGrassMaterial = this.buildPbrMaterial(
      scene,
      'mat-alpine-grass',
      grassTex,
      new Color3(0.38, 0.44, 0.28),
      0.92,
      0.35,
    );

    // Animated shallow water-crossing stream material
    const waterTextures = this.createWaterCrossingTextures(scene, texSize);
    this.waterAlbedo = waterTextures.albedo;
    this.waterBump = waterTextures.bump;

    this.waterCrossingMaterial = new PBRMaterial('mat-water-crossing', scene);
    this.waterCrossingMaterial.albedoTexture = this.waterAlbedo;
    this.waterCrossingMaterial.bumpTexture = this.waterBump;
    this.waterCrossingMaterial.bumpTexture.level = 0.65;
    this.waterCrossingMaterial.albedoColor = new Color3(0.65, 0.84, 0.92);
    this.waterCrossingMaterial.metallic = 0.04;
    this.waterCrossingMaterial.roughness = 0.14;
    this.waterCrossingMaterial.alpha = 0.74;
    this.waterCrossingMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.waterCrossingMaterial.backFaceCulling = false;
    this.materials.push(this.waterCrossingMaterial);

    // Vegetation & boulder PBR materials for ThinInstances and Rockfalls
    this.pineTrunkMaterial = new PBRMaterial('mat-pine-trunk', scene);
    this.pineTrunkMaterial.albedoColor = new Color3(0.3, 0.21, 0.15);
    this.pineTrunkMaterial.metallic = 0.0;
    this.pineTrunkMaterial.roughness = 0.94;
    this.materials.push(this.pineTrunkMaterial);

    this.pineFoliageMaterial = new PBRMaterial('mat-pine-foliage', scene);
    this.pineFoliageMaterial.albedoColor = new Color3(0.16, 0.29, 0.18);
    this.pineFoliageMaterial.metallic = 0.0;
    this.pineFoliageMaterial.roughness = 0.85;
    this.materials.push(this.pineFoliageMaterial);

    this.shrubMaterial = new PBRMaterial('mat-alpine-shrub', scene);
    this.shrubMaterial.albedoColor = new Color3(0.28, 0.34, 0.19);
    this.shrubMaterial.metallic = 0.0;
    this.shrubMaterial.roughness = 0.88;
    this.materials.push(this.shrubMaterial);

    this.boulderMaterial = this.buildPbrMaterial(
      scene,
      'mat-rockfall-boulder',
      schistTex,
      new Color3(0.42, 0.4, 0.37),
      0.88,
      0.6,
    );
  }

  public getWetness(): number {
    return this.wetness;
  }

  /**
   * Dynamically updates road/terrain wetness [0..1] in response to rain/storm weather:
   * reduces surface roughness and slightly darkens albedo for realistic wet sheen.
   */
  public setWetness(wetness: number): void {
    const w = clamp(wetness, 0, 1);
    this.wetness = w;

    const terrainRough = 0.88 - w * 0.56; // 0.88 dry -> 0.32 wet
    const terrainTone = 0.96 - w * 0.24; // 0.96 -> 0.72
    this.terrainMaterial.roughness = terrainRough;
    this.terrainMaterial.albedoColor.set(terrainTone, terrainTone, terrainTone);

    this.gravelMaterial.roughness = 0.86 - w * 0.54;
    const gTone = 1 - w * 0.26;
    this.gravelMaterial.albedoColor.set(0.55 * gTone, 0.51 * gTone, 0.45 * gTone);

    this.schistRockMaterial.roughness = 0.88 - w * 0.58;
    const sTone = 1 - w * 0.25;
    this.schistRockMaterial.albedoColor.set(0.46 * sTone, 0.45 * sTone, 0.43 * sTone);

    this.wetMudMaterial.roughness = 0.48 - w * 0.28; // 0.48 -> 0.20 slick mud
    this.alpineGrassMaterial.roughness = 0.92 - w * 0.45;
    this.boulderMaterial.roughness = 0.88 - w * 0.52;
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
          const angleU = u * Math.PI * 2;
          const angleV = v * Math.PI * 2;

          // Tileable periodic domain coordinates
          const nx = Math.cos(angleU) * 3.5 + 10;
          const nz = Math.sin(angleV) * 3.5 + 10;
          const macro = fbm2D(nx, nz, 4);
          const fine = hash2(x, y) - 0.5;

          let rVal = 200;
          let gVal = 200;
          let bVal = 200;
          let bumpVal = 128;
          let roughVal = 215;

          if (kind === 'schistRock') {
            const strata = Math.sin(angleV * 7 + Math.sin(angleU * 3) * 1.6) * 0.55 + macro;
            const lum = clamp(Math.round(206 + strata * 34 + fine * 24), 85, 255);
            rVal = lum;
            gVal = Math.round(lum * 0.98);
            bVal = Math.round(lum * 0.95);
            bumpVal = clamp(Math.round(128 + strata * 72 + fine * 32), 0, 255);
            roughVal = clamp(Math.round(220 - strata * 22 + fine * 18), 115, 255);
          } else if (kind === 'gravel') {
            const pebble = fbm2D(u * 36, v * 36, 3);
            const lum = clamp(Math.round(205 + pebble * 36 + fine * 42), 90, 255);
            rVal = lum;
            gVal = Math.round(lum * 0.96);
            bVal = Math.round(lum * 0.89);
            bumpVal = clamp(Math.round(130 + pebble * 65 + fine * 55), 0, 255);
            roughVal = clamp(Math.round(225 - pebble * 24 + fine * 24), 120, 255);
          } else if (kind === 'wetMud') {
            const rut = Math.exp(-Math.pow((u - 0.32) / 0.1, 2)) + Math.exp(-Math.pow((u - 0.68) / 0.1, 2));
            const swirl = fbm2D(nx * 1.4, nz * 1.4, 3);
            const lum = clamp(Math.round(178 + swirl * 32 - rut * 28 + fine * 16), 65, 240);
            rVal = lum;
            gVal = Math.round(lum * 0.82);
            bVal = Math.round(lum * 0.65);
            bumpVal = clamp(Math.round(128 + swirl * 42 - rut * 36 + fine * 18), 0, 255);
            roughVal = clamp(Math.round(145 - rut * 48 + swirl * 28), 55, 225);
          } else {
            // alpineGrass
            const tuft = fbm2D(u * 26, v * 26, 3);
            const lum = clamp(Math.round(188 + tuft * 38 + fine * 28), 75, 245);
            rVal = Math.round(lum * 0.84);
            gVal = lum;
            bVal = Math.round(lum * 0.62);
            bumpVal = clamp(Math.round(128 + tuft * 54 + fine * 36), 0, 255);
            roughVal = clamp(Math.round(235 + fine * 15), 180, 255);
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
      const heights = bImg.data.slice();
      const height = (x: number, y: number) =>
        heights[4 * (((y + size) % size) * size + (x + size) % size)];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = 4 * (y * size + x);
          const dx = height(x-1,y) - height(x+1,y);
          const dy = height(x,y+1) - height(x,y-1);
          const k = 127 / Math.hypot(dx,dy,128);
          bImg.data[i] = 128 + dx*k;
          bImg.data[i+1] = 128 + dy*k;
          bImg.data[i+2] = 128 + 128*k;
        }
      }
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

          const ripple =
            Math.sin(u * Math.PI * 12 + Math.sin(v * Math.PI * 6) * 1.4) * 0.45 +
            fbm2D(u * 14, v * 8, 3) * 0.55;
          const foam = clamp((ripple - 0.35) * 2.2, 0, 1);

          aImg.data[idx] = clamp(Math.round(115 + foam * 130), 0, 255);
          aImg.data[idx + 1] = clamp(Math.round(168 + foam * 80), 0, 255);
          aImg.data[idx + 2] = clamp(Math.round(188 + foam * 65), 0, 255);
          aImg.data[idx + 3] = 255;

          const bv = clamp(Math.round(128 + ripple * 85), 0, 255);
          bImg.data[idx] = bv;
          bImg.data[idx + 1] = bv;
          bImg.data[idx + 2] = bv;
          bImg.data[idx + 3] = 255;
        }
      }

      aCtx.putImageData(aImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
    }

    for (const tex of [albedo, bump]) {
      tex.update(true);
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 3;
      tex.vScale = 4;
      this.textures.push(tex);
    }

    return { albedo, bump };
  }
}
