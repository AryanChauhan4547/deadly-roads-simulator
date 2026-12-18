import { describe, expect, it } from 'vitest';
import { TrafficAISystem, type PlayerTrafficContext } from '../../src/ai/TrafficAISystem.ts';
import { projectChassisOntoRoad } from '../../src/ai/TrafficNegotiator.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { AITrafficState, RoadSample, WeatherState } from '../../src/schemas/index.ts';

const clear: WeatherState = {
  weather: 'clear', timeOfDayHours: 9, timeScaleMultiplier: 1,
  rainIntensity: 0, fogDensity: 0, visibilityM: 1500, surfaceFrictionMultiplier: 1, crosswindMps: 0
};
const dt = 1 / 30;
const road = 'seg-main-01';
const playerFar: PlayerTrafficContext = {
  worldPos: { x: 8000, y: 0, z: 8000 }, segmentId: 'seg-main-05',
  sNorm: .5, direction: 1, lateralOffsetM: 0, speedMs: 0, lengthM: 8, widthM: 2.5
};
type SeedAgent = {
  id: string; segmentId: string; sNorm: number; direction: 1 | -1; speedMs: number;
  lengthM: number; widthM: number; lateralOffsetM: number; targetLateralOffsetM: number; state: AITrafficState;
};

function scenario(wide: boolean | 'real', aM = 54, bM = 83) {
  const graph = createHimalayanRoadGraphSampler();
  const seg = graph.getSegment(road)!;
  // A completely straight deterministic test road. The shelf is unmarked;
  // its extra width goes away from the right-hand cliff, never into it.
  const width = (m: number) => 3.7 + (wide ? 3.0 * Math.max(0, Math.min(1, (m - 9) / 4, (58 - m) / 4)) : 0);
  const originalSample = graph.sampleSegment.bind(graph);
  graph.sampleSegment = (id: string, s: number): RoadSample => {
    const original = originalSample(id, s);
    if (id !== road || wide === 'real') return original;
    const m = s * seg.lengthM, w = width(m);
    return {
      ...original, widthM: w, shelfOffsetM: -(w - 3.7) / 2, worldPos: { x: 0, y: 0, z: m },
      tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
      cliffSide: 'right', isPassingBay: false, activeBayId: null
    };
  };
  if (wide !== 'real') seg.passingBays = [];
  const engine = new TrafficAISystem({ scene: null, roadGraph: graph, agentCount: 6 });
  // Pin only initial deterministic actors; decisions, acceleration, and all
  // subsequent positions are produced by the unmodified traffic update path.
  const agents = (engine as unknown as { agents: SeedAgent[] }).agents;
  agents.splice(2);
  for (const [i, a] of agents.entries()) Object.assign(a, {
    segmentId: road, sNorm: (i ? bM : aM) / seg.lengthM, direction: i ? -1 : 1, speedMs: 0,
    lateralOffsetM: 0, targetLateralOffsetM: 0, state: 'cruising',
  });
  return { engine, agents, lengthM: seg.lengthM, width, graph };
}

describe('continuous-width one-lane traffic', () => {
  it('backs to an unmarked widening, holds, passes with body clearance, then both resume', () => {
    const { engine, agents: [a, b], lengthM, width } = scenario(true);
    const states = new Set<AITrafficState>();
    let minA = 54, tuckedOverlap = false, clearThenResume = false;
    for (let i = 0; i < 2400; i++) {
      engine.update(dt, playerFar, clear, []);
      const aM = a.sNorm * lengthM, bM = b.sNorm * lengthM;
      minA = Math.min(minA, aM);
      states.add(a.state);
      states.add(b.state);
      const overlap = Math.abs(aM - bM) < (a.lengthM + b.lengthM) / 2;
      if (overlap) {
        expect(Math.abs(a.lateralOffsetM - b.lateralOffsetM)).toBeGreaterThanOrEqual((a.widthM + b.widthM) / 2 + 0.30);
        tuckedOverlap ||= a.state === 'holding_for_pass';
      }
      for (const [car, m] of [[a, aM], [b, bM]] as const) {
        for (const z of [m - car.lengthM / 2, m, m + car.lengthM / 2]) {
          const w = width(z), center = -(w - 3.7) / 2;
          expect(car.lateralOffsetM - car.widthM / 2).toBeGreaterThanOrEqual(center - w / 2 + 0.10);
          expect(car.lateralOffsetM + car.widthM / 2).toBeLessThanOrEqual(center + w / 2 - 0.10);
        }
      }
      if (tuckedOverlap && aM > bM + (a.lengthM + b.lengthM) / 2 + 3 && a.state === 'cruising' && b.state === 'cruising') {
        clearThenResume = true;
        break;
      }
    }
    expect(minA).toBeLessThan(50);
    expect(states).toContain('backing_for_room');
    expect(states).toContain('holding_for_pass');
    expect(states).toContain('passing_slowly');
    expect(tuckedOverlap).toBe(true);
    expect(clearThenResume).toBe(true);
    engine.dispose();
  });

  it('does not invent a turnout or squeeze two heavy vehicles through a 3.7 m shelf', () => {
    const { engine, agents: [a, b], lengthM } = scenario(false);
    for (let i = 0; i < 600; i++) {
      engine.update(dt, playerFar, clear, []);
      expect((b.sNorm - a.sNorm) * lengthM).toBeGreaterThan((a.lengthM + b.lengthM) / 2 + 1);
      expect(a.lateralOffsetM).toBe(0);
      expect(b.lateralOffsetM).toBe(0);
    }
    expect(Math.abs(a.speedMs) + Math.abs(b.speedMs)).toBeLessThan(0.1);
    expect(a.state).toBe('signaling_conflict');
    engine.dispose();
  });

  it('creeps into the gap a player creates by backing and never moves the player', () => {
    const { engine, agents, lengthM } = scenario(false, 50);
    agents.splice(1);
    const a = agents[0];
    let playerM = 63;
    for (let i = 0; i < 240; i++) engine.update(dt, {
      ...playerFar, segmentId: road, sNorm: playerM / lengthM,
      worldPos: { x: 0, y: 0, z: playerM }, direction: -1
    }, clear, []);
    const before = a.sNorm * lengthM;
    for (let i = 0; i < 300; i++) {
      if (i < 120) playerM += 1.5 * dt;
      const p = { ...playerFar, segmentId: road, sNorm: playerM / lengthM, worldPos: { x: 0, y: 0, z: playerM }, direction: -1 as const };
      engine.update(dt, p, clear, []);
      expect(p.sNorm).toBe(playerM / lengthM);
      expect(playerM - a.sNorm * lengthM).toBeGreaterThan((a.lengthM + p.lengthM!) / 2 + 1);
    }
    expect(a.sNorm * lengthM - before).toBeGreaterThan(4);
    expect(a.state).toBe('signaling_conflict');
    engine.dispose();
  });
  it('creeps past a freely parked player without requiring a trigger or controlling their vehicle', () => {
    const { engine, agents, lengthM } = scenario(true, 15);
    agents.splice(1);
    const a = agents[0];
    const playerM = 34;
    const player = Object.freeze({
      ...playerFar, segmentId: road, sNorm: playerM / lengthM,
      worldPos: { x: -3.2, y: 0, z: playerM }, lateralOffsetM: -3.2, direction: -1 as const
    });
    let overlap = false;
    for (let i = 0; i < 1300; i++) {
      engine.update(dt, player, clear, []);
      const gap = playerM - a.sNorm * lengthM;
      if (Math.abs(gap) < (a.lengthM + player.lengthM!) / 2) {
        expect(Math.abs(a.lateralOffsetM - player.lateralOffsetM)).toBeGreaterThan((a.widthM + player.widthM!) / 2 + 0.30);
        overlap = true;
      }
      if (overlap && gap < -(a.lengthM + player.lengthM!) / 2 - 3) break;
    }
    expect(overlap).toBe(true);
    expect(a.sNorm * lengthM).toBeGreaterThan(playerM + (a.lengthM + player.lengthM!) / 2 + 3);
    expect(a.state).toBe('cruising');
    engine.dispose();
  });

  it('does not treat a long bus parked diagonally as a straight narrow vehicle', () => {
    const { engine, agents, lengthM } = scenario(true, 15);
    agents.splice(1);
    const [a] = agents;
    const halfAngle = 3 * Math.PI / 8;
    const dims = projectChassisOntoRoad(
      { x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) },
      { lengthM: 9, widthM: 2.5, heightM: 3.3 },
      { tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 } },
    );
    expect(dims.direction).toBe(-1);
    expect(dims.widthM).toBeGreaterThan(8);
    const playerM = 34;
    const player = {
      ...playerFar, ...dims, segmentId: road, sNorm: playerM / lengthM,
      worldPos: { x: -2, y: 0, z: playerM }, lateralOffsetM: -2
    };
    for (let i = 0; i < 800; i++) {
      engine.update(dt, player, clear, []);
      expect(playerM - a.sNorm * lengthM).toBeGreaterThan((a.lengthM + player.lengthM) / 2 + 1);
    }
    expect(a.state).toBe('signaling_conflict');
    engine.dispose();
  });

  it('never backs into a player already occupying the rear path, regardless of heading', () => {
    const { engine, agents: [a, b], lengthM } = scenario(true);
    const playerM = 42;
    const player = {
      ...playerFar, segmentId: road, sNorm: playerM / lengthM,
      worldPos: { x: 0, y: 0, z: playerM }, direction: -1 as const
    };
    for (let i = 0; i < 400; i++) {
      engine.update(dt, player, clear, []);
      expect(a.sNorm * lengthM - playerM).toBeGreaterThan((a.lengthM + player.lengthM!) / 2 + 2);
      expect((b.sNorm - a.sNorm) * lengthM).toBeGreaterThan((a.lengthM + b.lengthM) / 2 + 1);
    }
    expect(a.state).toBe('signaling_conflict');
    engine.dispose();
  });

  it('completes the exchange on the playable Himalayan road, with no hand-authored bay', () => {
    const { engine, agents: [a, b], lengthM, graph } = scenario('real', 984, 1013);
    expect(graph.getSegment(road)!.passingBays).toEqual([]);
    let backed = false, passing = false, resumed = false;
    for (let i = 0; i < 2200; i++) {
      engine.update(dt, playerFar, clear, []);
      backed ||= a.speedMs < -0.2 || b.speedMs < -0.2;
      if (Math.abs((a.sNorm - b.sNorm) * lengthM) < (a.lengthM + b.lengthM) / 2) {
        passing = true;
        expect(Math.abs(a.lateralOffsetM - b.lateralOffsetM)).toBeGreaterThan((a.widthM + b.widthM) / 2 + 0.28);
      }
      // Check actual world-space hull corners on the curved playable terrain,
      // including the nose and tail (not just centre lateral offsets).
      if (i % 4 === 0) for (const hull of engine.getActiveHulls()) {
        const fl = Math.hypot(hull.forward.x, hull.forward.z);
        const right = { x: hull.forward.z / fl, y: 0, z: -hull.forward.x / fl };
        for (const side of [-1, 1]) for (const end of [-1, 1]) {
          const point = {
            x: hull.worldPos.x + end * hull.halfExtents.z * hull.forward.x + side * hull.halfExtents.x * right.x,
            y: hull.worldPos.y + end * hull.halfExtents.z * hull.forward.y,
            z: hull.worldPos.z + end * hull.halfExtents.z * hull.forward.z + side * hull.halfExtents.x * right.z,
          };
          const sample = graph.findClosestSample(point, road);
          const offset = (point.x - sample.worldPos.x) * sample.right.x + (point.z - sample.worldPos.z) * sample.right.z;
          expect(offset).toBeGreaterThan((sample.shelfOffsetM ?? 0) - sample.widthM / 2 + 0.08);
          expect(offset).toBeLessThan((sample.shelfOffsetM ?? 0) + sample.widthM / 2 - 0.08);
        }
      }
      if (passing && (a.sNorm - b.sNorm) * lengthM > (a.lengthM + b.lengthM) / 2 + 3 && a.state === 'cruising' && b.state === 'cruising') {
        resumed = true;
        break;
      }
    }
    expect({ backed, passing, resumed }).toEqual({ backed: true, passing: true, resumed: true });
    engine.dispose();
  });
});
