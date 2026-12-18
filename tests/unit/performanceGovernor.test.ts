import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { PerformanceGovernor } from '../../src/engine/PerformanceGovernor.ts';

describe('performance target switching', () => {
  it('preserves scaling while clearing the old target and transition interval', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const governor = new PerformanceGovernor(engine, scene, 'webgl2');
    try {
      governor.setDynamicResolutionEnabled(true, { targetFrameMs: 1000 / 60 });
      const before = governor.getDynamicResolutionState();
      governor.recordFrame(100, 1, 2);
      governor.setTargetFrameMs(1000 / 30);
      governor.recordFrame(47, 1, 2); // transition interval spanning the old target
      expect(governor.getTelemetry().framePacing).toBeNull();
      governor.recordFrame(33.33, 1, 2);
      governor.setTargetFrameMs(1000 / 30); // unchanged settings must not discard data
      expect(governor.getTelemetry().framePacing).toMatchObject({
        sampleCount: 1, targetMs: 33.33, overBudgetFrames: 0,
      });
      expect(governor.getDynamicResolutionState()).toMatchObject({
        targetFrameMs: 1000 / 30,
        currentHardwareScalingLevel: before.currentHardwareScalingLevel,
        baselineHardwareScalingLevel: before.baselineHardwareScalingLevel,
      });
    } finally {
      governor.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
