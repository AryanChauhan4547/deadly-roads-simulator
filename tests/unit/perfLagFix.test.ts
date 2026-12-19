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
  it('level1 SSR off, level2 +SSAO off, level3 +bloom/sharpen off, level4 +mirrors off', () => {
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
