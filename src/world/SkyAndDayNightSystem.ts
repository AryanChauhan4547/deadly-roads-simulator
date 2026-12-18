import { Constants } from '@babylonjs/core/Engines/constants';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
  GRAPHICS_PRESET_PROFILES,
  shadowFilteringQualityValue,
  type GraphicsPresetProfile,
} from '../engine/index.ts';
import type { GraphicsPreset, WeatherId } from '../schemas/index.ts';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const SKY_VERTEX_SHADER = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vLocalDir;

void main(void) {
  vLocalDir = normalize(position);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunColor;
uniform float uOvercast;
uniform float uStarVisibility;
uniform float uMieStrength;
uniform float uGoldenGlow;
uniform float uLightningFlash;
uniform float uTime;

varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbmClouds(vec3 dir) {
  vec3 p = dir * vec3(3.2, 6.5, 3.2) + vec3(uTime * 0.012, 0.0, uTime * 0.008);
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise3(p);
    p *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

void main(void) {
  vec3 dir = normalize(vLocalDir);
  float elev = dir.y;
  float upFactor = clamp(elev, 0.0, 1.0);

  float rayleighT = pow(upFactor, 0.52);
  vec3 sky = mix(uHorizonColor, uZenithColor, rayleighT);

  if (elev < 0.0) {
    float downT = clamp(-elev * 3.2, 0.0, 1.0);
    sky = mix(uHorizonColor, uGroundColor, downT);
  }

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);

  float horizonBand = exp(-abs(elev) * 6.5);
  float sunAzimuthGlow = pow(sunCos, 3.0) * horizonBand * uGoldenGlow;
  sky += vec3(1.0, 0.48, 0.16) * sunAzimuthGlow * 0.55;

  float mieHalo = pow(sunCos, 10.0) * 0.35 + pow(sunCos, 64.0) * 0.65;
  float sunDisc = smoothstep(0.99935, 0.99985, sunCos);
  float clearMask = 1.0 - smoothstep(0.2, 0.92, uOvercast);
  sky += uSunColor * (mieHalo * uMieStrength * clearMask + sunDisc * 2.4 * clearMask);

  // High-altitude crisp starfield at night
  if (uStarVisibility > 0.01 && elev > 0.0) {
    vec3 starGrid = floor(dir * 260.0);
    float starRand = hash31(starGrid);
    if (starRand > 0.9945) {
      vec3 cellCenter = normalize(starGrid + 0.5);
      float angularDist = length(dir - cellCenter) * 260.0;
      float starCore = smoothstep(0.45, 0.05, angularDist);
      float twinkle = 0.72 + 0.28 * sin(uTime * (2.0 + starRand * 5.0) + starRand * 62.8);
      float horizonFade = smoothstep(0.02, 0.28, elev);
      vec3 starTint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.92, 0.8), fract(starRand * 37.0));
      sky += starTint * starCore * twinkle * horizonFade * uStarVisibility * (1.0 - uOvercast * 0.9) * 1.4;
    }
  }

  if (elev > -0.05) {
    float cloudNoise = fbmClouds(dir / max(elev + 0.25, 0.25));
    float cloudCoverage = mix(0.62, 0.22, uOvercast);
    float cloudMask = smoothstep(cloudCoverage, cloudCoverage + 0.28, cloudNoise) * smoothstep(-0.04, 0.18, elev);
    vec3 cloudLit = mix(uHorizonColor * 0.95 + uSunColor * 0.22, uZenithColor * 0.55, uOvercast * 0.75);
    vec3 cloudDark = mix(uZenithColor * 0.65, uHorizonColor * 0.5, 0.5);
    vec3 cloudColor = mix(cloudDark, cloudLit, smoothstep(0.35, 0.8, cloudNoise));
    sky = mix(sky, cloudColor, cloudMask * mix(0.42, 0.92, uOvercast));
  }

  if (uLightningFlash > 0.001) {
    float flashGrad = 0.45 + 0.55 * smoothstep(-0.1, 0.7, elev);
    sky += vec3(0.75, 0.84, 1.0) * uLightningFlash * flashGrad * 0.95;
  }

  gl_FragColor = vec4(sky, 1.0);
}
`;


const RIDGE_VERTEX_SHADER = `
precision highp float;
attribute vec3 position;
attribute vec4 color;
uniform mat4 worldViewProjection;
varying vec4 vColor;
varying vec3 vLocal;
void main(void) {
  vColor = color;
  vLocal = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const RIDGE_FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uHazeColor;
uniform vec3 uSunDir;
uniform float uHaze;
uniform float uGolden;
uniform float uDim;
varying vec4 vColor;
varying vec3 vLocal;
void main(void) {
  vec3 col = vColor.rgb * uDim;
  // Warm alpenglow on snow (alpha encodes snow mask) facing the sun azimuth.
  vec2 dirXZ = normalize(vLocal.xz + vec2(0.0001));
  vec2 sunXZ = normalize(uSunDir.xz + vec2(0.0001));
  float sunFace = pow(max(dot(dirXZ, sunXZ), 0.0), 2.5);
  col += vec3(0.42, 0.18, 0.05) * sunFace * uGolden * vColor.a;
  // Atmospheric depth: far ring dissolves further into the haze colour.
  col = mix(col, uHazeColor, uHaze);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Distant ridge silhouette ring (Milestone 3): jagged snow-capped peaks
 * beyond the streamed vista, hazed by distance layer. Vertex alpha encodes
 * the snow mask for alpenglow. Deterministic trig-noise profile, original.
 */
function buildRidgeRing(
  scene: Scene,
  name: string,
  radius: number,
  baseHeight: number,
  peakHeight: number,
  snowLine: number,
  seed: number,
  material: ShaderMaterial,
): Mesh {
  const segments = 220;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const profile = (ang: number): number => {
    const n =
      Math.sin(ang * 3 + seed) * 0.42 +
      Math.sin(ang * 7 + seed * 2.1) * 0.27 +
      Math.sin(ang * 13 + seed * 4.7) * 0.18 +
      Math.sin(ang * 29 + seed * 9.3) * 0.09 +
      Math.sin(ang * 53 + seed * 17.1) * 0.04;
    const ridge = Math.pow(clamp01(0.5 + n), 1.35);
    return baseHeight + ridge * peakHeight;
  };
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const x = Math.cos(ang) * radius;
    const z = Math.sin(ang) * radius;
    const top = profile(ang);
    const facet = 0.82 + 0.36 * ((Math.sin(ang * 91 + seed) * 0.5) + 0.5);
    // Bottom vertex: deep blue-grey valley shadow.
    positions.push(x, -460, z);
    colors.push(0.16 * facet, 0.2 * facet, 0.27 * facet, 0);
    // Mid vertex: rock strata tone.
    const midY = top * 0.42;
    positions.push(x, midY, z);
    const midSnow = clamp01((midY - snowLine) / 260);
    colors.push(
      (0.3 + midSnow * 0.5) * facet,
      (0.34 + midSnow * 0.48) * facet,
      (0.42 + midSnow * 0.46) * facet,
      midSnow,
    );
    // Peak vertex: snow above the line, bright blue-white.
    positions.push(x, top, z);
    const snow = clamp01((top - snowLine) / 220);
    colors.push(
      (0.36 + snow * 0.58) * facet,
      (0.4 + snow * 0.54) * facet,
      (0.5 + snow * 0.48) * facet,
      snow,
    );
    if (i < segments) {
      const a = i * 3;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      indices.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.colors = colors;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.applyFog = false; // haze is baked into the shader by layer
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.metadata = { castShadow: false, heroRouteDetail: 'distantRidge' };
  return mesh;
}

/** Face size of the procedural IBL cube; a gradient + sun halo needs no more. */
const ENVIRONMENT_CUBE_SIZE = 64;
/** Minimum seconds between procedural IBL regenerations. */
const ENVIRONMENT_REGEN_MIN_INTERVAL_S = 2;

export interface SkyUpdateInput {
  timeOfDayHours: number;
  weather: WeatherId;
  followLocalPos?: Vector3;
  presetProfile?: GraphicsPresetProfile;
  dtS?: number;
  lightningFlash?: number;
}

/**
 * 24-hour Himalayan day-night cycle controlling sun/moon orbital vectors,
 * DirectionalLight, HemisphericLight, ShadowGenerator / CascadedShadowGenerator,
 * atmospheric Rayleigh/Mie sky dome, clouds, and twinkling night starfield.
 */
export class SkyAndDayNightSystem {
  private readonly scene: Scene;
  private readonly skyMesh: Mesh;
  private readonly skyMaterial: ShaderMaterial;
  private readonly ridgeMeshes: Mesh[] = [];
  private readonly ridgeMaterials: ShaderMaterial[] = [];
  private readonly sunLight: DirectionalLight;
  private readonly hemiLight: HemisphericLight;

  private shadowGenerator: ShadowGenerator | CascadedShadowGenerator | null = null;
  private activeShadowKey = '';
  private readonly shadowCasters = new Set<{ mesh: AbstractMesh; includeDescendants: boolean }>();

  private currentProfile: GraphicsPresetProfile;
  private environmentTexture: RawCubeTexture | null = null;
  private readonly environmentFaces: Uint8Array[] = Array.from({ length: 6 }, () =>
    new Uint8Array(ENVIRONMENT_CUBE_SIZE * ENVIRONMENT_CUBE_SIZE * 4),
  );
  private environmentKey = '';
  private lastEnvironmentRegenSec = Number.NEGATIVE_INFINITY;

  private readonly sunDirection = new Vector3(0.4, 0.75, 0.4).normalize();
  private readonly lightTowardSky = new Vector3(0.4, 0.75, 0.4).normalize();

  private elapsedSec = 0;
  private nightActive = false;
  private currentTimeHours = 9.5;

  // M5: deeper high-altitude zenith + cleaner horizon so the sky stops
  // reading as washed-out pale blue in chase view.
  private readonly cDayZenith = new Color3(0.05, 0.26, 0.62);
  private readonly cDayHorizon = new Color3(0.42, 0.68, 0.9);
  private readonly cDayGround = new Color3(0.23, 0.27, 0.3);
  private readonly cGoldenZenith = new Color3(0.16, 0.22, 0.4);
  private readonly cGoldenHorizon = new Color3(0.95, 0.56, 0.32);
  private readonly cGoldenGround = new Color3(0.2, 0.15, 0.17);
  private readonly cNightZenith = new Color3(0.012, 0.028, 0.07);
  private readonly cNightHorizon = new Color3(0.047, 0.094, 0.17);
  private readonly cNightGround = new Color3(0.02, 0.031, 0.059);
  private readonly cStormZenith = new Color3(0.12, 0.16, 0.2);
  private readonly cStormHorizon = new Color3(0.3, 0.35, 0.4);
  private readonly cFogHorizon = new Color3(0.62, 0.68, 0.74);

  private readonly cSunNoon = new Color3(1.0, 0.97, 0.91);
  private readonly cSunGolden = new Color3(1.0, 0.61, 0.3);
  private readonly cMoonTint = new Color3(0.56, 0.71, 1.0);

  private readonly zenithColor = new Color3();
  private readonly horizonColor = new Color3();
  private readonly groundColor = new Color3();
  private readonly sunColor = new Color3();
  private readonly hemiSkyColor = new Color3();
  private readonly hemiGroundColor = new Color3();
  private readonly fogColor = new Color3();

  constructor(scene: Scene, initialPreset: GraphicsPreset = 'High') {
    this.scene = scene;
    this.currentProfile = GRAPHICS_PRESET_PROFILES[initialPreset];

    this.skyMaterial = new ShaderMaterial(
      'mat-himalayan-sky',
      scene,
      {
        vertexSource: SKY_VERTEX_SHADER,
        fragmentSource: SKY_FRAGMENT_SHADER,
      },
      {
        attributes: ['position'],
        uniforms: [
          'worldViewProjection',
          'uSunDir',
          'uZenithColor',
          'uHorizonColor',
          'uGroundColor',
          'uSunColor',
          'uOvercast',
          'uStarVisibility',
          'uMieStrength',
          'uGoldenGlow',
          'uLightningFlash',
          'uTime',
        ],
        needAlphaBlending: false,
        needAlphaTesting: false,
      },
    );
    this.skyMaterial.backFaceCulling = false;
    this.skyMaterial.disableDepthWrite = true;

    this.skyMesh = MeshBuilder.CreateSphere(
      'himalayan-sky-dome',
      { diameter: 6000, segments: 24, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    this.skyMesh.material = this.skyMaterial;
    this.skyMesh.isPickable = false;
    this.skyMesh.applyFog = false;
    this.skyMesh.infiniteDistance = true;

    // Distant snow-ridge haze layers beyond the streamed vista (2 draws).
    const ridgeLayers: Array<[number, number, number, number, number, number]> = [
      // radius, baseHeight, peakHeight, snowLine, seed, haze
      [2050, 120, 620, 430, 1.7, 0.46],
      [2720, 260, 900, 640, 4.3, 0.72],
    ];
    for (let i = 0; i < ridgeLayers.length; i++) {
      const [radius, baseH, peakH, snowLine, seed, haze] = ridgeLayers[i];
      const mat = new ShaderMaterial(
        `mat-distant-ridge-${i}`,
        scene,
        { vertexSource: RIDGE_VERTEX_SHADER, fragmentSource: RIDGE_FRAGMENT_SHADER },
        {
          attributes: ['position', 'color'],
          uniforms: ['worldViewProjection', 'uHazeColor', 'uSunDir', 'uHaze', 'uGolden', 'uDim'],
          needAlphaBlending: false,
          needAlphaTesting: false,
        },
      );
      mat.backFaceCulling = false;
      mat.setFloat('uHaze', haze);
      mat.setFloat('uGolden', 0);
      mat.setFloat('uDim', 1);
      this.ridgeMaterials.push(mat);
      this.ridgeMeshes.push(
        buildRidgeRing(scene, `distant-ridge-${i}`, radius, baseH, peakH, snowLine, seed, mat),
      );
    }

    this.sunLight = new DirectionalLight('sun-directional-light', new Vector3(-0.4, -0.75, -0.4), scene);
    this.sunLight.intensity = 2.2;
    this.sunLight.shadowMinZ = 1;
    this.sunLight.shadowMaxZ = 220;

    this.hemiLight = new HemisphericLight('sky-hemi-light', new Vector3(0, 1, 0), scene);
    this.hemiLight.intensity = 0.8;

    this.syncShadowProfile(GRAPHICS_PRESET_PROFILES[initialPreset]);
    this.update({
      timeOfDayHours: 9.5,
      weather: 'clear',
      presetProfile: GRAPHICS_PRESET_PROFILES[initialPreset],
      dtS: 0,
    });
  }

  public getSunLight(): DirectionalLight {
    return this.sunLight;
  }

  public getHemiLight(): HemisphericLight {
    return this.hemiLight;
  }

  public getSunDirection(): Vector3 {
    return this.sunDirection.clone();
  }

  public getShadowGenerator(): ShadowGenerator | CascadedShadowGenerator | null {
    return this.shadowGenerator;
  }

  public isNight(): boolean {
    return this.nightActive;
  }

  public getTimeOfDayHours(): number {
    return this.currentTimeHours;
  }

  public addShadowCaster(mesh: AbstractMesh, includeDescendants = true): void {
    this.shadowCasters.add({ mesh, includeDescendants });
    this.shadowGenerator?.addShadowCaster(mesh, includeDescendants);
  }

  public removeShadowCaster(mesh: AbstractMesh): void {
    for (const entry of this.shadowCasters) {
      if (entry.mesh === mesh) {
        this.shadowCasters.delete(entry);
      }
    }
    this.shadowGenerator?.removeShadowCaster(mesh, true);
  }

  public syncShadowProfile(profile: GraphicsPresetProfile): void {
    this.currentProfile = profile;
    const key = `${profile.shadowsEnabled}_${profile.shadowMapSize}_${profile.shadowCascadeCount}_${profile.shadowMaxDistanceM}_${profile.shadowFilteringQuality}`;
    if (key === this.activeShadowKey) return;
    this.activeShadowKey = key;

    if (this.shadowGenerator) {
      this.shadowGenerator.dispose();
      this.shadowGenerator = null;
    }

    if (!profile.shadowsEnabled) {
      this.scene.shadowsEnabled = false;
      return;
    }

    this.scene.shadowsEnabled = true;

    if (profile.shadowCascadeCount >= 2) {
      const csm = new CascadedShadowGenerator(profile.shadowMapSize, this.sunLight);
      csm.numCascades = Math.min(4, Math.max(2, profile.shadowCascadeCount));
      csm.shadowMaxZ = profile.shadowMaxDistanceM;
      csm.lambda = 0.65;
      csm.bias = 0.004;
      csm.normalBias = 0.03;
      csm.stabilizeCascades = true;
      csm.autoCalcDepthBounds = false;
      // Soften cascade transitions; PCF quality is the per-preset cost knob
      // (PCSS/contact-hardening deliberately unused: cost + CSM artefacts).
      csm.cascadeBlendPercentage = 0.08;
      csm.usePercentageCloserFiltering = true;
      csm.filteringQuality = shadowFilteringQualityValue(profile.shadowFilteringQuality);
      this.shadowGenerator = csm;
    } else {
      const sg = new ShadowGenerator(profile.shadowMapSize, this.sunLight);
      sg.usePercentageCloserFiltering = true;
      sg.filteringQuality = shadowFilteringQualityValue(profile.shadowFilteringQuality);
      sg.bias = 0.002;
      sg.normalBias = 0.025;
      this.sunLight.shadowOrthoScale = 0.35;
      this.shadowGenerator = sg;
    }

    for (const entry of this.shadowCasters) {
      if (!entry.mesh.isDisposed()) {
        this.shadowGenerator.addShadowCaster(entry.mesh, entry.includeDescendants);
      }
    }
  }

  public update(input: SkyUpdateInput): void {
    const dt = clamp(input.dtS ?? 0.016, 0, 0.25);
    this.elapsedSec += dt;

    if (input.presetProfile) {
      this.syncShadowProfile(input.presetProfile);
    }

    const hours = ((input.timeOfDayHours % 24) + 24) % 24;
    this.currentTimeHours = hours;

    // 06:00 sunrise (0 rad), 12:00 zenith (PI/2), 18:00 sunset (PI), 00:00 nadir
    const dayAngle = ((hours - 6.0) / 24.0) * Math.PI * 2.0;
    const rawSunY = Math.sin(dayAngle) + 0.06;
    const sunX = Math.cos(dayAngle) * 0.88;
    const sunZ = -0.44;

    this.sunDirection.set(sunX, rawSunY, sunZ).normalize();
    const sunElev = this.sunDirection.y;
    this.nightActive = sunElev < -0.04;

    if (this.nightActive) {
      this.lightTowardSky
        .set(-this.sunDirection.x * 0.85, Math.max(0.28, -sunElev * 0.9), -this.sunDirection.z * 0.85)
        .normalize();
    } else {
      this.lightTowardSky
        .set(this.sunDirection.x, Math.max(0.14, sunElev), this.sunDirection.z)
        .normalize();
    }

    // Light shines downward along -lightTowardSky
    this.sunLight.direction.set(
      -this.lightTowardSky.x,
      -this.lightTowardSky.y,
      -this.lightTowardSky.z,
    );
    const follow = input.followLocalPos ?? Vector3.Zero();
    this.sunLight.position.set(
      follow.x + this.lightTowardSky.x * 130,
      follow.y + this.lightTowardSky.y * 130,
      follow.z + this.lightTowardSky.z * 130,
    );

    const dayWeight = smoothstep(-0.06, 0.24, sunElev);
    const goldenWeight =
      smoothstep(-0.12, 0.03, sunElev) * (1.0 - smoothstep(0.05, 0.28, sunElev));
    const nightWeight = 1.0 - smoothstep(-0.16, 0.02, sunElev);

    Color3.LerpToRef(this.cNightZenith, this.cDayZenith, dayWeight, this.zenithColor);
    Color3.LerpToRef(this.cNightHorizon, this.cDayHorizon, dayWeight, this.horizonColor);
    Color3.LerpToRef(this.cNightGround, this.cDayGround, dayWeight, this.groundColor);

    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.zenithColor, this.cGoldenZenith, goldenWeight * 0.85, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cGoldenHorizon, goldenWeight * 0.9, this.horizonColor);
      Color3.LerpToRef(this.groundColor, this.cGoldenGround, goldenWeight * 0.75, this.groundColor);
    }

    Color3.LerpToRef(this.cMoonTint, this.cSunNoon, dayWeight, this.sunColor);
    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.sunColor, this.cSunGolden, goldenWeight * 0.9, this.sunColor);
    }

    // Light balance under ACES + IBL: ACES rolls off highlights, so the sun
    // gets a modest boost on ACES presets; the procedural IBL now supplies
    // part of the ambient, so hemispheric fill is tapered in proportion to
    // environmentIntensity to avoid double-lighting. Low (no ACES, no IBL)
    // keeps the exact previous intensities.
    const profile = input.presetProfile ?? this.currentProfile;
    const sunBoost = profile.acesToneMapping ? 1.14 : 1.0;
    let sunIntensity = lerp(0.32, 2.55, dayWeight) * sunBoost;
    const hemiScale =
      (1 - 0.38 * Math.min(1, profile.environmentIntensity / 0.75)) *
      (profile.acesToneMapping ? 1.05 : 1.0);
    let hemiIntensity = lerp(0.28, 0.88, dayWeight) * hemiScale;
    let overcast = 0.08;
    let mieStrength = 0.85;

    if (input.weather === 'fog') {
      overcast = 0.74;
      mieStrength = 0.22;
      sunIntensity *= 0.42;
      hemiIntensity *= 0.88;
      const fScale = 0.22 + 0.78 * dayWeight;
      const fogTarget = this.cFogHorizon.scale(fScale);
      Color3.LerpToRef(this.horizonColor, fogTarget, 0.75, this.horizonColor);
      Color3.LerpToRef(this.zenithColor, fogTarget, 0.58, this.zenithColor);
    } else if (input.weather === 'rain') {
      overcast = 0.82;
      mieStrength = 0.18;
      sunIntensity *= 0.44;
      hemiIntensity *= 0.76;
      const stormScale = 0.2 + 0.8 * dayWeight;
      Color3.LerpToRef(this.zenithColor, this.cStormZenith, 0.65, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cStormHorizon.scale(stormScale), 0.68, this.horizonColor);
    } else if (input.weather === 'storm') {
      overcast = 0.96;
      mieStrength = 0.08;
      sunIntensity *= 0.26;
      hemiIntensity *= 0.62;
      const stormScale = 0.18 + 0.65 * dayWeight;
      Color3.LerpToRef(this.zenithColor, this.cStormZenith, 0.85, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cStormHorizon.scale(stormScale), 0.84, this.horizonColor);
    }

    // Golden hour: low sun punches warmer/stronger through the haze.
    if (goldenWeight > 0.001 && input.weather === 'clear') {
      sunIntensity *= 1 + goldenWeight * 0.22;
      hemiIntensity *= 1 - goldenWeight * 0.12;
    }
    // Fake drifting cloud shadows: slow large-scale sun modulation on clear
    // days (real cloud shadows would need a second shadow pass). Hemi fill
    // compensates slightly so shadows read as cloud, not exposure flicker.
    if (input.weather === 'clear' && dayWeight > 0.55) {
      const cloudDrift =
        Math.sin(this.elapsedSec * 0.045) * 0.6 +
        Math.sin(this.elapsedSec * 0.013 + 2.1) * 0.4;
      const cloudFactor = 1 - clamp01(cloudDrift) * 0.13;
      sunIntensity *= cloudFactor;
      hemiIntensity *= 1 + (1 - cloudFactor) * 0.35;
    }

    const lightning = clamp01(input.lightningFlash ?? 0);
    Color3.LerpToRef(this.horizonColor, this.zenithColor, 0.35, this.hemiSkyColor);
    const gScale = 0.24 + 0.76 * dayWeight;
    this.hemiGroundColor.set(0.35 * gScale, 0.31 * gScale, 0.26 * gScale);
    // Fog sits between horizon and zenith for aerial depth; golden hour
    // warms it toward the sunset band so distance glows instead of greying.
    Color3.LerpToRef(this.horizonColor, this.zenithColor, 0.16, this.fogColor);
    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.fogColor, this.cGoldenHorizon, goldenWeight * 0.45, this.fogColor);
    }

    if (lightning > 0.01) {
      Color3.LerpToRef(this.sunColor, this.cMoonTint, Math.min(0.65, lightning), this.sunColor);
      Color3.LerpToRef(this.fogColor, this.cFogHorizon, Math.min(0.45, lightning * 0.5), this.fogColor);
    }

    this.sunLight.diffuse.copyFrom(this.sunColor);
    this.sunLight.intensity = sunIntensity + lightning * 2.8;

    this.hemiLight.diffuse.copyFrom(this.hemiSkyColor);
    this.hemiLight.groundColor.copyFrom(this.hemiGroundColor);
    this.hemiLight.intensity = hemiIntensity + lightning * 1.1;

    this.scene.fogColor.copyFrom(this.fogColor);

    this.syncEnvironment(profile, input.weather, sunElev, goldenWeight, overcast, dayWeight);

    // Update sky shader uniforms
    this.skyMesh.position.copyFrom(follow);
    this.skyMaterial.setVector3('uSunDir', this.sunDirection);
    this.skyMaterial.setColor3('uZenithColor', this.zenithColor);
    this.skyMaterial.setColor3('uHorizonColor', this.horizonColor);
    this.skyMaterial.setColor3('uGroundColor', this.groundColor);
    this.skyMaterial.setColor3('uSunColor', this.sunColor);
    this.skyMaterial.setFloat('uOvercast', overcast);
    this.skyMaterial.setFloat('uStarVisibility', nightWeight);
    this.skyMaterial.setFloat('uMieStrength', mieStrength);
    this.skyMaterial.setFloat('uGoldenGlow', goldenWeight);
    this.skyMaterial.setFloat('uLightningFlash', lightning);
    this.skyMaterial.setFloat('uTime', this.elapsedSec);

    // Ridge haze layers follow the player like the sky dome; haze colour
    // tracks fog so weather/time changes dissolve them correctly.
    for (const ridge of this.ridgeMeshes) ridge.position.copyFrom(follow);
    for (const mat of this.ridgeMaterials) {
      mat.setColor3('uHazeColor', this.fogColor);
      mat.setVector3('uSunDir', this.sunDirection);
      mat.setFloat('uGolden', goldenWeight * (input.weather === 'clear' ? 1 : 0.25));
      mat.setFloat('uDim', 0.14 + dayWeight * 0.95);
    }
  }

  /**
   * Procedural image-based lighting without external assets: a 64px
   * RawCubeTexture painted from the same zenith/horizon/ground/sun colours
   * as the sky shader (gradient + soft sun halo, mipmaps generated for
   * roughness-blurred PBR reflections/irradiance). Regenerated only when the
   * quantized day phase or weather changes, at most every
   * ENVIRONMENT_REGEN_MIN_INTERVAL_S. Preset-gated via
   * profile.environmentIntensity: 0 (Low) detaches the texture entirely so
   * PBR materials compile without IBL.
   *
   * Limitations: LDR (8-bit) and no spherical-polynomial irradiance, so
   * diffuse IBL samples the blurred mip chain — directional but soft. That
   * is the clean low-cost route in Babylon 9; an HDR .env asset would be
   * better still but needs an external asset the project does not have.
   */
  private syncEnvironment(
    profile: GraphicsPresetProfile,
    weather: WeatherId,
    sunElev: number,
    goldenWeight: number,
    overcast: number,
    dayWeight: number,
  ): void {
    this.scene.environmentIntensity = profile.environmentIntensity;

    if (profile.environmentIntensity <= 0) {
      if (this.scene.environmentTexture === this.environmentTexture) {
        this.scene.environmentTexture = null;
      }
      this.environmentKey = '';
      return;
    }

    const key = `${weather}_${Math.round(sunElev / 0.07)}_${Math.round(goldenWeight * 4)}`;
    const needsTexture = !this.environmentTexture || this.scene.environmentTexture !== this.environmentTexture;
    if (!needsTexture && key === this.environmentKey) return;
    if (
      !needsTexture &&
      this.elapsedSec - this.lastEnvironmentRegenSec < ENVIRONMENT_REGEN_MIN_INTERVAL_S
    ) {
      return;
    }

    this.paintEnvironmentFaces(overcast, dayWeight);
    if (!this.environmentTexture) {
      this.environmentTexture = new RawCubeTexture(
        this.scene,
        this.environmentFaces,
        ENVIRONMENT_CUBE_SIZE,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        true, // generate mipmaps for roughness-based IBL sampling
        false,
      );
      this.environmentTexture.name = 'procedural-sky-environment';
      // Colours are authored display-referred like the sky shader output.
      this.environmentTexture.gammaSpace = true;
    } else {
      this.environmentTexture.update(
        this.environmentFaces,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        false,
      );
    }
    if (this.scene.environmentTexture !== this.environmentTexture) {
      this.scene.environmentTexture = this.environmentTexture;
    }
    this.environmentKey = key;
    this.lastEnvironmentRegenSec = this.elapsedSec;
  }

  private paintEnvironmentFaces(overcast: number, dayWeight: number): void {
    const size = ENVIRONMENT_CUBE_SIZE;
    const sun = this.sunDirection;
    const clearMask = (1 - smoothstep(0.2, 0.92, overcast)) * dayWeight;
    // Babylon cube face order: +X, -X, +Y, -Y, +Z, -Z.
    for (let face = 0; face < 6; face++) {
      const data = this.environmentFaces[face];
      for (let y = 0; y < size; y++) {
        const v = 1 - ((y + 0.5) / size) * 2;
        for (let x = 0; x < size; x++) {
          const u = ((x + 0.5) / size) * 2 - 1;
          let dx = 0;
          let dy = 0;
          let dz = 0;
          switch (face) {
            case 0: dx = 1; dy = v; dz = -u; break;
            case 1: dx = -1; dy = v; dz = u; break;
            case 2: dx = u; dy = 1; dz = v; break;
            case 3: dx = u; dy = -1; dz = -v; break;
            case 4: dx = u; dy = v; dz = 1; break;
            default: dx = -u; dy = v; dz = -1; break;
          }
          const invLen = 1 / Math.hypot(dx, dy, dz);
          dx *= invLen;
          dy *= invLen;
          dz *= invLen;

          let r: number;
          let g: number;
          let b: number;
          if (dy >= 0) {
            const t = Math.pow(dy, 0.52);
            r = lerp(this.horizonColor.r, this.zenithColor.r, t);
            g = lerp(this.horizonColor.g, this.zenithColor.g, t);
            b = lerp(this.horizonColor.b, this.zenithColor.b, t);
          } else {
            const t = clamp01(-dy * 3.2);
            r = lerp(this.horizonColor.r, this.groundColor.r, t);
            g = lerp(this.horizonColor.g, this.groundColor.g, t);
            b = lerp(this.horizonColor.b, this.groundColor.b, t);
          }

          const sunCos = Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z);
          const halo = (Math.pow(sunCos, 8) * 0.3 + Math.pow(sunCos, 64) * 0.45) * clearMask;
          r += this.sunColor.r * halo;
          g += this.sunColor.g * halo;
          b += this.sunColor.b * halo;

          const offset = (y * size + x) * 4;
          data[offset] = Math.round(clamp01(r) * 255);
          data[offset + 1] = Math.round(clamp01(g) * 255);
          data[offset + 2] = Math.round(clamp01(b) * 255);
          data[offset + 3] = 255;
        }
      }
    }
  }

  public dispose(): void {
    this.shadowGenerator?.dispose();
    this.shadowGenerator = null;
    this.shadowCasters.clear();
    if (this.environmentTexture) {
      if (this.scene.environmentTexture === this.environmentTexture) {
        this.scene.environmentTexture = null;
      }
      this.environmentTexture.dispose();
      this.environmentTexture = null;
    }
    for (const ridge of this.ridgeMeshes) ridge.dispose(false, false);
    this.ridgeMeshes.length = 0;
    for (const mat of this.ridgeMaterials) mat.dispose(false, false);
    this.ridgeMaterials.length = 0;
    this.skyMesh.dispose(false, false);
    this.skyMaterial.dispose(false, false);
    this.sunLight.dispose();
    this.hemiLight.dispose();
  }
}
