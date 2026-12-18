import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import {
  computeCurveGradientSpeedMs,
  computeFollowSpeedMs,
  keepLeftOffsetM,
} from '../../src/ai/PassingBayNegotiator.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { WeatherCatalogSpec, WeatherState } from '../../src/schemas/index.ts';

const catalog = weatherPresetsJson as WeatherCatalogSpec;
function weather(): WeatherState {
  const p = catalog.presets.clear;
  return {
    weather: p.id, timeOfDayHours: 10, timeScaleMultiplier: 1,
    rainIntensity: p.rainIntensity, fogDensity: p.fogDensity,
    visibilityM: p.visibilityM, surfaceFrictionMultiplier: p.surfaceFrictionMultiplier,
    crosswindMps: p.crosswindMps,
  };
}
const telemetry = {
  speedKmh: 0, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0,
  airPressurePsi: 115, immobilized: false, gear: 1,
};

describe('traffic follow / curve / keep-left (M4)', () => {
  it('follow speed stops at min gap and never exceeds desired', () => {
    expect(computeFollowSpeedMs({ gapM: 6, leadSpeedMs: 0, desiredMs: 9 }).speedMs).toBe(0);
    expect(computeFollowSpeedMs({ gapM: 3, leadSpeedMs: 0, desiredMs: 9 }).speedMs).toBe(0);
    const far = computeFollowSpeedMs({ gapM: 80, leadSpeedMs: 5, desiredMs: 9 });
    expect(far.speedMs).toBeLessThanOrEqual(9);
    const near = computeFollowSpeedMs({ gapM: 12, leadSpeedMs: 0, desiredMs: 9 });
    expect(near.speedMs).toBeGreaterThan(0);
    expect(near.speedMs).toBeLessThan(6);
    expect(near.braking).toBe(true);
  });

  it('curve and gradient caps slow heavy vehicles', () => {
    const straight = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: 0 });
    expect(straight).toBe(9);
    const hairpin = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0.9, lookaheadM: 20, gradientPctAlongTravel: 0 });
    expect(hairpin).toBeLessThan(6);
    const climb = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: 12 });
    expect(climb).toBeLessThan(7);
    const descent = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: -10 });
    expect(descent).toBeLessThanOrEqual(9 * 0.72 + 0.01);
  });

  it('keep-left offset flips with travel direction and stays on road', () => {
    expect(keepLeftOffsetM(1, 3.6, 2.35)).toBeLessThan(0);
    expect(keepLeftOffsetM(-1, 3.6, 2.35)).toBeGreaterThan(0);
    expect(Math.abs(keepLeftOffsetM(1, 3.0, 2.4))).toBeLessThanOrEqual(0.3);
  });

  it('AI stops behind a stopped same-direction player instead of ramming/clipping', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
    const target = engine.getAIVehicles().find((a) => a.segmentId.startsWith('seg-main')) ?? engine.getAIVehicles()[0];
    const segLen = roadGraph.getSegmentActualLengthM(target.segmentId);
    // Player stopped 55 m ahead of the AI, SAME direction (the M4 regression case)
    const playerSNorm = Math.max(0.05, Math.min(0.95, target.sNorm + (55 / segLen) * target.direction));
    const playerSample = roadGraph.sampleSegment(target.segmentId, playerSNorm);
    let minGapM = Infinity;
    for (let i = 0; i < 500; i++) {
      const snaps = engine.update({
        dt: 0.05,
        playerPose: {
          worldPos: playerSample.worldPos, segmentId: target.segmentId, sNorm: playerSNorm,
          direction: target.direction, lateralOffsetM: 0, inPassingBay: false, lengthM: 8.2,
        },
        vehicleTelemetry: telemetry, weather: weather(), rockfalls: [],
      });
      const ai = snaps.aiVehicles.find((a) => a.id === target.id)!;
      if (ai.segmentId === target.segmentId) {
        const dist = (playerSNorm - ai.sNorm) * target.direction * segLen;
        minGapM = Math.min(minGapM, dist);
        // AI must never pass through / beyond the stopped player on this segment
        expect(dist).toBeGreaterThan(4);
      }
    }
    const ai = engine.getAIVehicles().find((a) => a.id === target.id)!;
    // Stopped or crawling behind the player, not reversing away as if oncoming
    expect(ai.speedKmh).toBeLessThan(6);
    expect(ai.state).not.toBe('reversing_to_bay');
    expect(minGapM).toBeGreaterThan(4);
    engine.dispose();
  });
});
