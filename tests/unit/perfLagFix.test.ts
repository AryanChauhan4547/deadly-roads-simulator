import { describe, expect, it } from 'vitest';
import { detectInitialPreset, clampAdaptiveLevel } from '../../src/engine/adaptiveQuality.ts';
import { GRAPHICS_PRESET_PROFILES, GraphicsPresetManager } from '../../src/engine/GraphicsPresetManager.ts';

describe('lag fix: first-run preset detection', () => {
  it('Mac Safari / Apple GPU starts Medium (smooth tier)', () => {
    expect(detectInitialPreset({ userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit Safari/605', renderer: 'Apple M1' })).toBe('Medium');
    expect(detectInitialPreset({ userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit Safari/605', renderer: null })).toBe('Medium');
  });
  it('discrete GPU keeps High; Intel integrated gets Medium', () => {
    expect(detectInitialPreset({ userAgent: 'Windows Chrome', renderer: 'NVIDIA GeForce RTX 4060' })).toBe('High');
    expect(detectInitialPreset({ userAgent: 'Windows Chrome', renderer: 'Intel Iris Xe' })).toBe('Medium');
  });
});

describe('lag fix: adaptive post ladder', () => {
  const c = GRAPHICS_PRESET_PROFILES.Cinematic;
  it('level1 SSR off, level2 +SSAO off, level3 +bloom off (sharpen kept), level4 +mirrors off', () => {
    expect(GraphicsPresetManager.applyAdaptiveLadder(c, 1).ssrEnabled).toBe(false);
    const l2 = GraphicsPresetManager.applyAdaptiveLadder(c, 2);
    expect(l2.ssaoEnabled).toBe(false);
    const l3 = GraphicsPresetManager.applyAdaptiveLadder(c, 3);
    expect(l3.bloomEnabled).toBe(false); expect(l3.shadowCasterBudget).toBeLessThanOrEqual(70);
    expect(GraphicsPresetManager.applyAdaptiveLadder(c, 4).mirrorRttEnabled).toBe(false);
    expect(clampAdaptiveLevel(99)).toBe(4); expect(clampAdaptiveLevel(-2)).toBe(0);
  });
  it('preset budgets fit integrated GPU', () => {
    expect(GRAPHICS_PRESET_PROFILES.Medium.maxDevicePixelRatio).toBeLessThanOrEqual(1);
    expect(GRAPHICS_PRESET_PROFILES.High.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(GRAPHICS_PRESET_PROFILES.High.maxDevicePixelRatio).toBeLessThanOrEqual(1.25);
    expect(GRAPHICS_PRESET_PROFILES.Cinematic.shadowCasterBudget).toBeLessThanOrEqual(140);
  });
});

import { aiMassKg, computeImpactPush } from '../../src/ai/TrafficAISystem.ts';
describe('AI weight very low (Aryan)', () => {
  it('low-speed tap easily shoves bus/truck', () => {
    expect(aiMassKg('bus')).toBeLessThanOrEqual(1200);
    const tap = computeImpactPush({ playerMassKg: 11000, aiMassKg: aiMassKg('bus'), relVelAlongNormalMs: 1.5 });
    expect(tap.aiDeltaVMs).toBeGreaterThan(3);
    expect(tap.playerSpeedLossFrac).toBeLessThan(0.1);
  });
});

import { resolveHardwareScalingLevel } from '../../src/engine/GraphicsPresetManager.ts';
import { sharpnessFloorMaxScaling } from '../../src/engine/PerformanceGovernor.ts';
describe('blur fix: sharpness floor + ladder-first', () => {
  it('Medium on Retina (DPR2) renders 1.0 effective, not 0.8', () => {
    const hsl = resolveHardwareScalingLevel(GRAPHICS_PRESET_PROFILES.Medium, 2);
    expect(1 / hsl).toBeCloseTo(1.0, 5);
  });
  it('governor can never crush Medium to 0.4 effective again', () => {
    // Medium baseline scaling 1.0 -> floor cap 1.25 (0.8 effective worst case)
    expect(sharpnessFloorMaxScaling(1.0)).toBeCloseTo(1.25, 5);
    expect(1 / sharpnessFloorMaxScaling(1.0)).toBeGreaterThanOrEqual(0.8);
    // High baseline 0.8 -> cap 1.08 (0.926 effective); Cinematic 0.667 -> 0.9
    expect(sharpnessFloorMaxScaling(0.8)).toBeCloseTo(1.08, 5);
    expect(sharpnessFloorMaxScaling(2 / 3)).toBeCloseTo(0.9, 5);
    // Low may go lower but bounded at 0.6 effective
    expect(1 / sharpnessFloorMaxScaling(1.333)).toBeGreaterThanOrEqual(0.59);
  });
  it('adaptive ladder never kills sharpen; raises it at level 3', () => {
    const l3 = GraphicsPresetManager.applyAdaptiveLadder(GRAPHICS_PRESET_PROFILES.Cinematic, 3);
    expect(l3.sharpenEnabled).toBe(true);
    expect(l3.sharpenEdgeAmount).toBeGreaterThanOrEqual(0.55);
    expect(l3.bloomEnabled).toBe(false);
  });
  it('High/Cinematic use MSAA not FXAA (sharp edges); Medium keeps FXAA+strong sharpen', () => {
    expect(GRAPHICS_PRESET_PROFILES.High.fxaaEnabled).toBe(false);
    expect(GRAPHICS_PRESET_PROFILES.High.pipelineSamples).toBeGreaterThanOrEqual(2);
    expect(GRAPHICS_PRESET_PROFILES.Cinematic.fxaaEnabled).toBe(false);
    expect(GRAPHICS_PRESET_PROFILES.Medium.sharpenEdgeAmount).toBeGreaterThanOrEqual(0.45);
  });
});
