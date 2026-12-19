import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { EffectRenderer, EffectWrapper } from '@babylonjs/core/Materials/effectRenderer';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Scene } from '@babylonjs/core/scene';
import type { CameraPoseSample, WarpUniforms } from './FrameGeneration.ts';

/**
 * Babylon presenter for frame generation (see FrameGeneration.ts for the
 * technique and its limits).
 *
 * Real frames render the scene — including the preset post pipeline —
 * into an off-screen RenderTargetTexture via camera.outputRenderTarget,
 * then a fullscreen pass blits it to the canvas unchanged. Generated
 * frames skip the scene render entirely and blit the same target warped
 * to the current camera pose. When frame generation is inactive the
 * presenter is fully detached and the game renders directly to canvas,
 * exactly as before (zero overhead, identical image).
 *
 * The blit is a raw passthrough of already tone-mapped pixels: no colour
 * conversion is applied in either direction, so real frames presented
 * through the target match direct rendering.
 */

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec3 camPosCurrent;
uniform vec3 camPosPrevious;
uniform mat3 rotCurrent;
uniform mat3 rotPreviousInv;
uniform vec2 tanHalfFov;
uniform float nominalDepthM;
uniform float warpStrength;
uniform float maxUvShift;
uniform vec2 texelSize;

void main(void) {
  vec4 base = texture2D(textureSampler, vUV);
  if (warpStrength <= 0.001) {
    gl_FragColor = base;
    return;
  }
  // Current-pixel ray in current camera space (+Z forward, Babylon LH).
  // vUV origin is bottom-left, matching NDC y-up.
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 dirView = normalize(vec3(ndc.x * tanHalfFov.x, ndc.y * tanHalfFov.y, 1.0));
  vec3 worldPoint = camPosCurrent + (rotCurrent * dirView) * nominalDepthM;
  vec3 inPrevious = rotPreviousInv * (worldPoint - camPosPrevious);
  if (inPrevious.z <= 0.1) {
    gl_FragColor = base;
    return;
  }
  vec2 prevNdc = vec2(
    (inPrevious.x / inPrevious.z) / tanHalfFov.x,
    (inPrevious.y / inPrevious.z) / tanHalfFov.y
  );
  vec2 warpedUv = prevNdc * 0.5 + 0.5;
  // Cap the shift (anti-swim) and fade out near the frame edge where the
  // previous frame has no data (disocclusion), instead of smearing edge
  // pixels across the screen.
  vec2 shift = warpedUv - vUV;
  float shiftLen = length(shift);
  if (shiftLen > maxUvShift) {
    warpedUv = vUV + shift * (maxUvShift / shiftLen);
  }
  vec2 edge = min(warpedUv, 1.0 - warpedUv);
  float edgeFade = smoothstep(0.0, 0.02, min(edge.x, edge.y));
  vec2 wuv = clamp(warpedUv, 0.001, 0.999);
  vec4 warped = texture2D(textureSampler, wuv);
  // CAS-style unsharp on the generated frame only: bilinear reprojection
  // softens every other presented frame (perceived as blur in motion).
  // 4 neighbour taps at render texel size, contrast-clamped to avoid halos.
  vec3 blur = (
    texture2D(textureSampler, wuv + vec2(texelSize.x, 0.0)).rgb +
    texture2D(textureSampler, wuv - vec2(texelSize.x, 0.0)).rgb +
    texture2D(textureSampler, wuv + vec2(0.0, texelSize.y)).rgb +
    texture2D(textureSampler, wuv - vec2(0.0, texelSize.y)).rgb
  ) * 0.25;
  vec3 detail = warped.rgb - blur;
  warped.rgb += detail * 0.45 * clamp(1.0 - abs(detail) * 2.0, 0.25, 1.0);
  gl_FragColor = mix(base, warped, warpStrength * edgeFade);
}
`;

export class FrameGenerationPresenter {
  private readonly engine: AbstractEngine;
  private readonly scene: Scene;
  private readonly camera: Camera;
  private readonly effectRenderer: EffectRenderer;
  private readonly effectWrapper: EffectWrapper;
  private target: RenderTargetTexture | null = null;
  private targetWidth = 0;
  private targetHeight = 0;
  private samples: number;
  private pendingWarp: WarpUniforms | null = null;
  private disposed = false;

  /**
   * @param samples MSAA samples for the off-screen target. Presets whose
   * post pipeline already anti-aliases pass 1; presets with no pipeline
   * (Low) pass 4 so real frames keep the canvas MSAA they would have had.
   */
  constructor(engine: AbstractEngine, scene: Scene, camera: Camera, samples = 1) {
    this.engine = engine;
    this.scene = scene;
    this.camera = camera;
    this.samples = samples;
    this.effectRenderer = new EffectRenderer(engine);
    this.effectWrapper = new EffectWrapper({
      engine,
      name: 'deadly-roads-frame-generation',
      fragmentShader: FRAGMENT_SHADER,
      useAsPostProcess: true,
      uniformNames: [
        'camPosCurrent',
        'camPosPrevious',
        'rotCurrent',
        'rotPreviousInv',
        'tanHalfFov',
        'nominalDepthM',
        'warpStrength',
        'maxUvShift',
        'texelSize',
      ],
      samplerNames: ['textureSampler'],
    });
    this.effectWrapper.onApplyObservable.add(() => {
      if (!this.target) return;
      const effect = this.effectWrapper.effect;
      effect.setTexture('textureSampler', this.target);
      effect.setFloat2('texelSize', 1 / Math.max(1, this.targetWidth), 1 / Math.max(1, this.targetHeight));
      const warp = this.pendingWarp;
      if (warp) {
        effect.setFloat3('camPosCurrent', ...warp.camPosCurrent);
        effect.setFloat3('camPosPrevious', ...warp.camPosPrevious);
        effect.setMatrix3x3('rotCurrent', warp.rotCurrent);
        effect.setMatrix3x3('rotPreviousInv', warp.rotPreviousInv);
        effect.setFloat2('tanHalfFov', warp.tanHalfFov[0], warp.tanHalfFov[1]);
        effect.setFloat('nominalDepthM', warp.nominalDepthM);
        effect.setFloat('warpStrength', warp.warpStrength);
        effect.setFloat('maxUvShift', warp.maxUvShift);
      } else {
        effect.setFloat('warpStrength', 0);
      }
    });
  }

  /** Shader compiled and target allocated: safe to route frames here. */
  public isReady(): boolean {
    return !this.disposed && this.effectWrapper.isReady();
  }

  public setSamples(samples: number): void {
    if (samples === this.samples) return;
    this.samples = samples;
    // Recreate lazily at the new sample count on the next real frame.
    this.disposeTarget();
  }

  /**
   * Route the next scene.render() into the off-screen target.
   * Returns false when not ready — caller must render directly instead.
   */
  public beginRealFrame(): boolean {
    if (!this.isReady()) return false;
    const width = Math.max(1, this.engine.getRenderWidth());
    const height = Math.max(1, this.engine.getRenderHeight());
    if (!this.target || width !== this.targetWidth || height !== this.targetHeight) {
      this.disposeTarget();
      this.target = new RenderTargetTexture(
        'deadly-roads-frame-generation-target',
        { width, height },
        this.scene,
        false,
        true,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        false,
        Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
        true,
        true,
        false,
        Constants.TEXTUREFORMAT_RGBA,
        false,
        this.samples,
      );
      // Raw passthrough of tone-mapped pixels; never gamma-convert.
      this.target.gammaSpace = false;
      this.targetWidth = width;
      this.targetHeight = height;
    }
    this.camera.outputRenderTarget = this.target;
    return true;
  }

  /** Present the just-rendered real frame to the canvas, unwarped. */
  public presentRealFrame(): void {
    this.camera.outputRenderTarget = null;
    this.pendingWarp = null;
    if (this.target) this.effectRenderer.render(this.effectWrapper);
  }

  /** Present a generated frame: previous real frame warped to now. */
  public presentGeneratedFrame(warp: WarpUniforms): void {
    this.camera.outputRenderTarget = null;
    this.pendingWarp = warp;
    if (this.target) this.effectRenderer.render(this.effectWrapper);
    this.pendingWarp = null;
  }

  /** Stop routing through the target (menus/photo/showroom/off). */
  public detach(): void {
    if (this.camera.outputRenderTarget === this.target) {
      this.camera.outputRenderTarget = null;
    }
  }

  /** Current camera pose for warp math, in scene-local coordinates. */
  public captureCameraPose(): CameraPoseSample {
    const world = this.camera.getWorldMatrix();
    const m = world.m;
    // Basis columns of the camera world matrix -> quaternion via trace.
    const trace = m[0] + m[5] + m[10];
    let x = 0, y = 0, z = 0, w = 1;
    if (trace > 0) {
      const s = Math.sqrt(trace + 1) * 2;
      w = 0.25 * s;
      x = (m[6] - m[9]) / s;
      y = (m[8] - m[2]) / s;
      z = (m[1] - m[4]) / s;
    } else if (m[0] > m[5] && m[0] > m[10]) {
      const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2;
      w = (m[6] - m[9]) / s;
      x = 0.25 * s;
      y = (m[4] + m[1]) / s;
      z = (m[8] + m[2]) / s;
    } else if (m[5] > m[10]) {
      const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2;
      w = (m[8] - m[2]) / s;
      x = (m[4] + m[1]) / s;
      y = 0.25 * s;
      z = (m[9] + m[6]) / s;
    } else {
      const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2;
      w = (m[1] - m[4]) / s;
      x = (m[8] + m[2]) / s;
      y = (m[9] + m[6]) / s;
      z = 0.25 * s;
    }
    const pos = this.camera.globalPosition;
    const width = Math.max(1, this.engine.getRenderWidth());
    const height = Math.max(1, this.engine.getRenderHeight());
    return {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      quat: { x, y, z, w },
      fovRad: this.camera.fov,
      aspect: width / height,
    };
  }

  private disposeTarget(): void {
    this.detach();
    this.target?.dispose();
    this.target = null;
    this.targetWidth = 0;
    this.targetHeight = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeTarget();
    this.effectWrapper.dispose();
    this.effectRenderer.dispose();
  }
}
