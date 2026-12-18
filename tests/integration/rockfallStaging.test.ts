import { expect, it } from 'vitest';
import { EventBus } from '../../src/engine/EventBus.ts';
import type { IRoadGraphQuery, RockfallRuntimeState } from '../../src/schemas/index.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { workStep } from '../../src/world/RoadCrew.ts';
import { WEATHER_CATALOG } from '../../src/world/WeatherAndDisasterSystem.ts';
import { RockfallReactionPlanner, type RockfallPlanAgent } from '../../src/ai/RockfallReactionPlanner.ts';

const actual = createHimalayanRoadGraphSampler();

function stage(wall: boolean) {
  const segment = { ...actual.getGraph().segments[0], lengthM: 200 };
  const origin = actual.sampleSegment(segment.id, 0.4);
  const sample = (s: number) => {
    // Plain geometry: ten metres of transition, twenty metres of hillside.
    const extra = wall ? Math.max(0, Math.min(3, (0.49 - s) * 100, (s - 0.25) * 100)) : 0;
    return { ...origin, sNorm: s, widthM: 3.5 + extra, shelfOffsetM: -extra / 2,
      cliffSide: wall ? 'right' as const : 'both' as const, worldPos: { x: 0, y: 0, z: s * 200 },
      tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 } };
  };
  const graph: IRoadGraphQuery = { getGraph: () => actual.getGraph(),
    getConnectedSegments: () => [], findShortestRoute: () => null,
    findClosestSample: pos => sample(pos.z / 200), sampleSegment: (_id, s) => sample(s) };
  const bus = new EventBus();
  let calls = 0;
  bus.on('ai:recovery_requested', () => { calls++; });
  const planner = new RockfallReactionPlanner(graph, [], bus);
  const blockage: RockfallRuntimeState = { id: 'blocked', segmentId: segment.id, status: 'blocking',
    elapsedSinceBlockingS: 2, boulderPositions: [sample(0.64).worldPos] };
  planner.syncRockfalls([blockage]);
  const agent: RockfallPlanAgent = { id: 'truck', segmentId: segment.id, sNorm: 0.5,
    direction: 1, targetNodeId: segment.toNodeId, routeSegmentIds: [segment.id],
    worldPos: sample(0.5).worldPos, lengthM: 8, widthM: 2.4, speedMs: 0, maxCruiseMs: 8,
    state: 'cruising', hasAlternateRoute: false, recoveryRequestedForZoneId: null,
    blockedWaitS: 0, reversingToUpstreamForBypass: false, bypassRoute: null, targetLateralOffsetM: 0 };
  const tick = (rearOccupied: boolean) => {
    const r = planner.planAgentReaction(agent, segment, rearOccupied, 0.1);
    if (r.reversing) agent.sNorm -= r.targetSpeedMs * 0.1 / segment.lengthM;
    agent.worldPos = sample(agent.sNorm).worldPos;
    return r;
  };
  return { tick, agent, planner, calls: () => calls, sample };
}

it('backs a few metres into actual inland ground, holds clear, then requests recovery only once', () => {
  const sim = stage(true);
  expect(sim.tick(false).reversing).toBe(true);
  for (let i = 0; i < 300; i++) {
    const r = sim.tick(false), road = sim.sample(sim.agent.sNorm);
    // No fore/aft oscillation back into approaching-distance logic.
    if (!r.reversing) expect(r.targetSpeedMs).toBe(0);
    expect(r.targetLateralOffsetM - 1.2).toBeGreaterThanOrEqual(road.shelfOffsetM - road.widthM/2 - 0.02);
    expect(r.targetLateralOffsetM + 1.2).toBeLessThanOrEqual(road.shelfOffsetM + road.widthM/2 + 0.02);
  }
  expect((0.5 - sim.agent.sNorm) * 200).toBeGreaterThan(3);
  expect((0.5 - sim.agent.sNorm) * 200).toBeLessThanOrEqual(24);
  expect(sim.tick(false).targetLateralOffsetM).toBeLessThan(-1);
  expect(sim.calls()).toBe(1);
  sim.planner.syncRockfalls([]);
  expect(sim.tick(false).handled).toBe(false);
});

it('aborts a short retreat if the rear is occupied and never makes up ground between two cliffs', () => {
  const occupied = stage(true);
  expect(occupied.tick(false).reversing).toBe(true);
  const prior = occupied.agent.sNorm;
  for (let i = 0; i < 60; i++) expect(occupied.tick(true).targetSpeedMs).toBe(0);
  expect(occupied.agent.sNorm).toBe(prior);
  expect(occupied.calls()).toBe(1);
  const narrow = stage(false);
  for (let i = 0; i < 60; i++) expect(narrow.tick(false).reversing).toBe(false);
  expect(narrow.agent.sNorm).toBe(0.5);
  expect(narrow.calls()).toBe(1);
});

it('counts debris near a real inland shoulder but does not block inspection on clear space beyond the cliff', () => {
  const zone = { ...WEATHER_CATALOG.rockfallZones[0], segmentId: 'seg-main-01', sNorm: 21/26 };
  const site = actual.sampleSegment(zone.segmentId, zone.sNorm);
  expect(site.cliffSide).toBe('right');
  const edges = [site.shelfOffsetM! - site.widthM/2, site.shelfOffsetM! + site.widthM/2];
  const result = (lat: number) => {
    const order = { phase: 'inspection' as const, distanceM: 0, seconds: 44.9, removed: 1 };
    const rock = { x: site.worldPos.x + lat * site.right.x, y: site.worldPos.y,
      z: site.worldPos.z + lat * site.right.z };
    workStep(order, 0.2, actual, zone, [rock], 1, false);
    return order;
  };
  expect(result(edges[0] - 1.8).phase).toBe('clearance');
  expect(result(edges[1] + 2.3).phase).toBe('return');
});
