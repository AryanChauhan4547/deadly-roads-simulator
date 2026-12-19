import { describe, expect, it } from 'vitest';
import {
  FRAME_GEN_MAX_UV_SHIFT,
  FRAME_GEN_MAX_WARP_STRENGTH,
  FrameGenerationController,
  computeWarpUniforms,
  interpolationAlpha,
  isWarpSafe,
  type CameraPoseSample,
  type PresentedFrameKind,
} from '../../src/engine/FrameGeneration.ts';
import {
  createDefaultSaveGame,
  validateAndMigrateSaveGame,
} from '../../src/schemas/save.ts';

function drive(
  controller: FrameGenerationController,
  frames: number,
  intervalMs: number,
  eligible = true,
): PresentedFrameKind[] {
  const kinds: PresentedFrameKind[] = [];
  let nowMs = 0;
  for (let i = 0; i < frames; i++) {
    nowMs += intervalMs;
    kinds.push(controller.nextFrame({ eligible, presentedIntervalMs: intervalMs, nowMs }));
  }
  return kinds;
}

const pose = (patch: Partial<CameraPoseSample> = {}): CameraPoseSample => ({
  pos: { x: 0, y: 3, z: 0 },
  quat: { x: 0, y: 0, z: 0, w: 1 },
  fovRad: 0.92,
  aspect: 16 / 9,
  ...patch,
});

describe('frame generation pacing', () => {
  it('On: alternates real/generated for 30 rendered -> 60 presented', () => {
    const c = new FrameGenerationController('on');
    const kinds = drive(c, 120, 1000 / 60);
    expect(kinds[0]).toBe('real');
    expect(kinds.filter((k) => k === 'real')).toHaveLength(60);
    expect(kinds.filter((k) => k === 'generated')).toHaveLength(60);
    const t = c.getTelemetry();
    expect(t.active).toBe(true);
    expect(t.presentedFps).toBeGreaterThan(58);
    expect(t.renderedFps).toBeGreaterThan(28);
    expect(t.renderedFps).toBeLessThan(32);
    expect(t.lastInterpolationAlpha).toBeGreaterThan(0.4);
    expect(t.lastInterpolationAlpha).toBeLessThan(0.6);
  });

  it('Off: never generates', () => {
    const c = new FrameGenerationController('off');
    const kinds = drive(c, 240, 1000 / 30);
    expect(kinds.every((k) => k === 'real')).toBe(true);
    expect(c.getTelemetry().active).toBe(false);
    expect(c.getTelemetry().generatedFrames).toBe(0);
  });

  it('ineligible (menu/pause/photo/showroom/30 FPS lock): never generates', () => {
    const c = new FrameGenerationController('on');
    const kinds = drive(c, 120, 1000 / 60, false);
    expect(kinds.every((k) => k === 'real')).toBe(true);
    expect(c.getTelemetry().active).toBe(false);
  });

  it('stall interval forces a real frame instead of generating stale', () => {
    const c = new FrameGenerationController('on');
    drive(c, 10, 1000 / 60);
    // Next would be generated, but a 50 ms hitch must render for real.
    const kind = c.nextFrame({ eligible: true, presentedIntervalMs: 50, nowMs: 1000 });
    expect(kind).toBe('real');
  });

  it('resetHistory forces the next frame real (camera cut/pause/teleport)', () => {
    const c = new FrameGenerationController('on');
    drive(c, 5, 1000 / 60); // ends on a real frame
    c.resetHistory();
    expect(c.nextFrame({ eligible: true, presentedIntervalMs: 1000 / 60, nowMs: 200 })).toBe('real');
    expect(c.nextFrame({ eligible: true, presentedIntervalMs: 1000 / 60, nowMs: 217 })).toBe('generated');
  });
});

describe('frame generation Auto', () => {
  it('stays off at native 60 FPS', () => {
    const c = new FrameGenerationController('auto');
    const kinds = drive(c, 600, 1000 / 60); // 10 s
    expect(kinds.every((k) => k === 'real')).toBe(true);
    expect(c.getTelemetry().active).toBe(false);
  });

  it('engages after sustained sub-50 rendered FPS, not on a brief dip', () => {
    const c = new FrameGenerationController('auto');
    // 0.5 s at 40 FPS: brief dip, not yet sustained (engage sustain 0.8 s).
    drive(c, 20, 25);
    expect(c.getTelemetry().active).toBe(false);
    // Continue at 40 FPS rendered; once engaged, presented cadence is
    // 60 FPS with alternate generated frames.
    let generated = 0;
    let nowMs = 500;
    for (let i = 0; i < 600 && generated === 0; i++) {
      nowMs += 25;
      if (c.nextFrame({ eligible: true, presentedIntervalMs: 25, nowMs }) === 'generated') {
        generated++;
      }
    }
    expect(generated).toBe(1);
    expect(c.getTelemetry().active).toBe(true);
  });

  it('disengages when the native probe measures sustained ~60 FPS', () => {
    const c = new FrameGenerationController('auto');
    // Engage: sustained 40 FPS native.
    drive(c, 200, 25);
    expect(c.getTelemetry().active).toBe(true);
    // Now the machine recovers: presented frames arrive at 60 FPS.
    // Auto probes natively after its interval and must switch off.
    let nowMs = 5000;
    for (let i = 0; i < 60 * 70; i++) { // probe interval now 60 s (no periodic dip)
      nowMs += 1000 / 60;
      c.nextFrame({ eligible: true, presentedIntervalMs: 1000 / 60, nowMs });
    }
    expect(c.getTelemetry().active).toBe(false);
    const before = c.getTelemetry().generatedFrames;
    drive(c, 120, 1000 / 60);
    expect(c.getTelemetry().generatedFrames).toBe(before);
  });

  it('stays engaged when the probe still measures low native FPS', () => {
    const c = new FrameGenerationController('auto');
    drive(c, 200, 25); // engage at 40 FPS native
    expect(c.getTelemetry().active).toBe(true);
    // Presented cadence holds 60 only because of generation; during the
    // native probe frames arrive at 40 FPS again, so Auto must stay on.
    let nowMs = 5000;
    let generatedAfterProbeWindow = 0;
    for (let i = 0; i < 60 * 70; i++) { // probe interval now 60 s (no periodic dip)
      nowMs += 1000 / 60;
      // Emulate: generating -> 16.7 ms presented; probing/native -> 25 ms.
      const interval = c.isActive() ? 1000 / 60 : 25;
      const kind = c.nextFrame({ eligible: true, presentedIntervalMs: interval, nowMs });
      if (i > 60 * 15 && kind === 'generated') generatedAfterProbeWindow++;
    }
    expect(c.getTelemetry().active).toBe(true);
    expect(generatedAfterProbeWindow).toBeGreaterThan(0);
  });
});

describe('warp math', () => {
  it('identity pose produces zero shift', () => {
    const warp = computeWarpUniforms(pose(), pose());
    expect(Math.abs(warp.centerUvShift.x)).toBeLessThan(1e-6);
    expect(Math.abs(warp.centerUvShift.y)).toBeLessThan(1e-6);
  });

  it('camera yaw right shifts sampled content right (world moves left)', () => {
    // Yaw +0.02 rad about +Y (left-handed: turns toward +X/right).
    const half = 0.01;
    const current = pose({ quat: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) } });
    const warp = computeWarpUniforms(pose(), current);
    // Current centre ray lands right of centre in the previous frame, so
    // the shader samples right of centre: content appears shifted left.
    expect(warp.centerUvShift.x).toBeGreaterThan(0.002);
    expect(Math.abs(warp.centerUvShift.y)).toBeLessThan(0.001);
  });

  it('caps warp strength and shift under large motion', () => {
    const current = pose({ pos: { x: 3.5, y: 3, z: 0 } });
    const warp = computeWarpUniforms(pose(), current);
    expect(warp.warpStrength).toBeLessThanOrEqual(FRAME_GEN_MAX_WARP_STRENGTH);
    expect(Math.hypot(warp.centerUvShift.x, warp.centerUvShift.y))
      .toBeLessThanOrEqual(FRAME_GEN_MAX_UV_SHIFT + 1e-6);
  });

  it('strength scale softens cab-camera warp', () => {
    const current = pose({ pos: { x: 0.2, y: 3, z: 0.4 } });
    const full = computeWarpUniforms(pose(), current, 1);
    const cab = computeWarpUniforms(pose(), current, 0.45);
    expect(cab.warpStrength).toBeLessThan(full.warpStrength);
  });

  it('isWarpSafe rejects teleports, cuts and FOV jumps', () => {
    expect(isWarpSafe(pose(), pose({ pos: { x: 0.1, y: 3, z: 0.3 } }))).toBe(true);
    expect(isWarpSafe(pose(), pose({ pos: { x: 50, y: 3, z: 0 } }))).toBe(false);
    const half = 0.5; // 1 rad yaw
    expect(isWarpSafe(pose(), pose({
      quat: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) },
    }))).toBe(false);
    expect(isWarpSafe(pose(), pose({ fovRad: 1.4 }))).toBe(false);
  });

  it('interpolationAlpha is the midpoint at 30 -> 60 and clamps', () => {
    expect(interpolationAlpha(1000 / 60, 1000 / 30)).toBeCloseTo(0.5, 5);
    expect(interpolationAlpha(0, 33.3)).toBe(0);
    expect(interpolationAlpha(100, 33.3)).toBe(1);
    expect(interpolationAlpha(10, 0)).toBe(0);
  });
});

describe('frame generation setting persistence', () => {
  it('defaults to Auto in a new save', () => {
    expect(createDefaultSaveGame().frameGenerationMode).toBe('auto');
  });

  it('migrates old saves without the field to Auto and sanitizes junk', () => {
    const legacy = { ...createDefaultSaveGame() } as Record<string, unknown>;
    delete legacy.frameGenerationMode;
    expect(validateAndMigrateSaveGame(legacy)?.frameGenerationMode).toBe('auto');
    expect(validateAndMigrateSaveGame({
      ...createDefaultSaveGame(),
      frameGenerationMode: 'on',
    })?.frameGenerationMode).toBe('on');
    expect(validateAndMigrateSaveGame({
      ...createDefaultSaveGame(),
      frameGenerationMode: 'dlss-ultra',
    })?.frameGenerationMode).toBe('auto');
  });
});
