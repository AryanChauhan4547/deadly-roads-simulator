import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';
import type { PerformanceTelemetry, RendererBackend } from '../schemas/index.ts';

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
}

export class PerformanceGovernor {
  private readonly engine: AbstractEngine;
  private readonly scene: Scene;
  private readonly backend: RendererBackend;
  private readonly instrumentation: SceneInstrumentation;

  private readonly frameWindowMs: number[] = [];
  private readonly maxSamples = 60;
  private lastPhysicsStepMs = 0;
  private lastActiveChunks = 0;

  constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;
    this.instrumentation = new SceneInstrumentation(scene);
    this.instrumentation.captureFrameTime = false;
    this.instrumentation.captureRenderTime = true;
  }

  public recordFrame(frameMs: number, physicsStepMs: number, activeChunks: number): void {
    const safeMs = Number.isFinite(frameMs) && frameMs > 0 ? Math.min(frameMs, 250) : 16.67;
    this.frameWindowMs.push(safeMs);
    if (this.frameWindowMs.length > this.maxSamples) {
      this.frameWindowMs.shift();
    }
    this.lastPhysicsStepMs = physicsStepMs;
    this.lastActiveChunks = activeChunks;
  }

  public getTelemetry(): PerformanceTelemetry {
    const count = this.frameWindowMs.length;
    const avgFrameMs =
      count > 0 ? this.frameWindowMs.reduce((acc, v) => acc + v, 0) / count : 16.67;
    const fps = Math.round((1000 / Math.max(1, avgFrameMs)) * 10) / 10;

    let activeVertices = 0;
    const activeMeshes = this.scene.getActiveMeshes();
    for (let i = 0; i < activeMeshes.length; i++) {
      const mesh = activeMeshes.data[i];
      if (mesh && typeof mesh.getTotalVertices === 'function') {
        activeVertices += mesh.getTotalVertices();
      }
    }

    const perfWithMem =
      typeof performance !== 'undefined'
        ? (performance as Performance & { memory?: PerformanceMemoryLike })
        : undefined;
    const usedBytes = perfWithMem?.memory?.usedJSHeapSize;
    const jsHeapUsedMb =
      typeof usedBytes === 'number' ? Math.round((usedBytes / (1024 * 1024)) * 10) / 10 : null;

    return {
      rendererBackend: this.backend,
      fps,
      frameMs: Math.round(avgFrameMs * 100) / 100,
      physicsStepMs: Math.round(this.lastPhysicsStepMs * 100) / 100,
      drawCalls: Math.round(this.instrumentation.drawCallsCounter.current),
      activeVertices,
      activeChunks: this.lastActiveChunks,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      hardwareScaling: this.engine.getHardwareScalingLevel(),
      jsHeapUsedMb,
    };
  }

  public dispose(): void {
    this.instrumentation.dispose();
  }
}
