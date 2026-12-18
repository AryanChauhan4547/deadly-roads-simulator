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
    if (work?.phase === 'clearance' && work.removed === Math.min(1, zone.boulderCount - 1) && !loaded) {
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

import { RescueDispatch } from '../../src/ai/RescueDispatch.ts';

it('dispatches the rescue coach, waits at a closure and reaches the stranded bus once', () => {
  const graph = createHimalayanRoadGraphSampler();
  const origin = new FloatingOriginManager();
  const zone = WEATHER_CATALOG.rockfallZones[0];
  const site = graph.sampleSegment(zone.segmentId,0.49);
  const dispatch = new RescueDispatch(graph,origin);
  dispatch.request(site,false,14);
  expect(dispatch.call?.role).toBe('Rescue coach');
  const closed = new WeatherAndDisasterSystem(null,graph,origin);
  closed.triggerRockfall(zone.id);
  expect(dispatch.step(1,closed.getRockfallStates(),false)).toBe(false);
  expect(dispatch.call?.phase).toBe('waiting for clearance');
  expect(dispatch.call?.s).toBe(0);
  const restored = new RescueDispatch(graph,origin,undefined,dispatch.call);
  let arrivals = 0;
  for (let i=0; i<2000; i++) if (restored.step(0.25,[],false)) arrivals++;
  expect(arrivals).toBe(1);
  expect(restored.call?.phase).toBe('on scene');
  expect(restored.call?.s).toBeLessThan(site.sNorm);
  restored.dispose();
  expect(restored.call).toBeUndefined();
  closed.dispose();
});

it('restores temperature and sight distance after descending out of cloud', () => {
  const system = new WeatherAndDisasterSystem(null,createHimalayanRoadGraphSampler(),new FloatingOriginManager());
  system.setWeather('rain');
  const at = (y: number) => {
    const p = {x:0,y,z:0};
    system.update(0.1,p,p,false);
    return system.getWeatherState();
  };
  const base = at(2800);
  const summit = at(3900);
  expect(summit.temperatureC!).toBeLessThan(base.temperatureC!);
  expect(summit.visibilityM).toBeLessThan(base.visibilityM);
  expect(at(2800)).toEqual(base);
  system.dispose();
});
