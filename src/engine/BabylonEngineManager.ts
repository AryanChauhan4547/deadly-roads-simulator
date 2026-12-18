import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import type { RendererBackend } from '../schemas/index.ts';

export interface BabylonEngineInitOptions {
  forceWebGL2?: boolean;
  antialias?: boolean;
}

export class BabylonEngineManager {
  public readonly engine: AbstractEngine;
  public readonly scene: Scene;
  public readonly backend: RendererBackend;
  private readonly resizeHandler: () => void;
  private disposed = false;

  private constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;

    this.resizeHandler = () => {
      if (!this.disposed) {
        this.engine.resize();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.resizeHandler, { passive: true });
    }
  }

  public static async create(
    canvas: HTMLCanvasElement,
    options: BabylonEngineInitOptions = {},
  ): Promise<BabylonEngineManager> {
    const antialias = options.antialias ?? true;
    const rendererParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('renderer')
        : null;
    // WebGPUEngine requires external glslang/twgsl compilers for GLSL ShaderMaterials
    // unless WGSL shaders are provided; default to reliable WebGL2 unless ?renderer=webgpu.
    const tryWebGPU = !options.forceWebGL2 && rendererParam === 'webgpu';

    let engine: AbstractEngine | null = null;
    let backend: RendererBackend = 'webgl2';

    if (tryWebGPU && typeof navigator !== 'undefined' && 'gpu' in navigator) {
      try {
        const supported = await WebGPUEngine.IsSupportedAsync;
        if (supported) {
          const webgpu = new WebGPUEngine(canvas, {
            antialias,
            powerPreference: 'high-performance',
            adaptToDeviceRatio: true,
          });
          await webgpu.initAsync();
          engine = webgpu;
          backend = 'webgpu';
        }
      } catch (err) {
        console.warn('[BabylonEngineManager] WebGPU initialization failed, falling back to WebGL2:', err);
        engine = null;
      }
    }

    if (!engine) {
      engine = new Engine(canvas, antialias, {
        preserveDrawingBuffer: false,
        stencil: true,
        powerPreference: 'high-performance',
        antialias,
        adaptToDeviceRatio: true,
      });
      backend = 'webgl2';
    }

    const scene = new Scene(engine);
    // Pale alpine horizon tone: any frame where the sky dome has not yet
    // covered the viewport (first frame, menu edges) reads as daylight,
    // not as the near-black backdrop that made the menu look unlit.
    scene.clearColor = new Color4(0.42, 0.55, 0.66, 1.0);
    scene.useRightHandedSystem = false;

    // Performance flags, deliberately conservative:
    // - skipPointerMovePicking: gameplay input is keyboard/touch/DOM UI; no
    //   scene picking exists, so per-pointer-move raycasts are pure waste.
    // - NOT blockMaterialDirtyMechanism: wetness, paint, emissive lamps and
    //   dash textures mutate materials at runtime and rely on dirty checks.
    // - NOT skipFrustumClipping / performancePriority Aggressive: frustum
    //   culling is what keeps streamed chunks + AI fleets affordable.
    // - NOT a selection octree: chunks/AI stream and move constantly and the
    //   floating-origin rebase shifts roots, so octree upkeep would cost
    //   more than the linear active-mesh scan it replaces at this mesh count.
    scene.skipPointerMovePicking = true;
    scene.constantlyUpdateMeshUnderPointer = false;

    // Filmic first frame, before GraphicsPresetManager.applyPreset runs:
    // pin ACES (Babylon defaults to standard tone mapping) with the High
    // preset's exposure/contrast. applyPreset overwrites these per preset,
    // so this is only a baseline.
    const imageProcessing = scene.imageProcessingConfiguration;
    imageProcessing.isEnabled = true;
    imageProcessing.toneMappingEnabled = true;
    imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    imageProcessing.exposure = 1.1;
    imageProcessing.contrast = 1.11;
    imageProcessing.ditheringEnabled = true;
    imageProcessing.vignetteEnabled = false;

    // Baseline IBL strength for the procedural sky environment texture
    // (SkyAndDayNightSystem); GraphicsPresetManager/SkyAndDayNightSystem
    // overwrite this from the active preset profile.
    scene.environmentIntensity = 0.55;

    return new BabylonEngineManager(engine, scene, backend);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.resizeHandler);
    }
    this.scene.dispose();
    this.engine.dispose();
  }
}
