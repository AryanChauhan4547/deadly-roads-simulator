import { it, expect } from 'vitest';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { WeatherAndDisasterSystem, WEATHER_CATALOG } from '../../src/world/WeatherAndDisasterSystem.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { RockfallReactionPlanner } from '../../src/ai/RockfallReactionPlanner.ts';

it.each(WEATHER_CATALOG.rockfallZones)('persists dispatch and closes $id until debris is clear and inspected', zone => {
  const graph = createHimalayanRoadGraphSampler();
  const system = new WeatherAndDisasterSystem(null, graph, new FloatingOriginManager());
  const planner = new RockfallReactionPlanner(graph, WEATHER_CATALOG.rockfallZones);
  const p = graph.sampleSegment(zone.segmentId,zone.sNorm).worldPos;
  system.triggerRockfall(zone.id);
  const phases = new Set<string>();
  let loaded = false, moved = false;
  for (let tick=0; tick<6000; tick++) {
    const states = system.getRockfallStates();
    const state = states.find(s => s.id === zone.id)!;
    planner.syncRockfalls(states);
    if (state.status === 'cleared') {
      expect(planner.getBlockedSegmentIds().has(zone.segmentId)).toBe(false);
      phases.add('reopened');
      break;
    }
    expect(planner.getBlockedSegmentIds().has(zone.segmentId)).toBe(true);
    const work = state.work;
    phases.add(work?.phase ?? state.status);
    if (work?.phase === 'clearance' && work.removed === 1 && !loaded) {
      system.loadRockfallStates(structuredClone(states));
      expect(system.getRockfallStates()).toEqual(states);
      loaded = true;
    }
    if (work?.phase === 'inspection') expect(work.removed).toBe(zone.boulderCount);
    system.update(0.25,p,p);
    if (work?.phase === 'clearance' && !work.removed) {
      const next = system.getRockfallStates().find(s => s.id === zone.id)!.boulderPositions[0];
      const prev = state.boulderPositions[0];
      const distance = Math.hypot(next.x-prev.x,next.y-prev.y,next.z-prev.z);
      expect(distance).toBeLessThan(0.21);
      if (distance > 0.1) moved = true;
    }
  }
  expect(loaded && moved).toBe(true);
  expect([...phases]).toEqual(['falling','blocking','dispatch','approach','clearance','inspection','return','reopened']);
  system.dispose();
});
