import { expect, it, vi } from 'vitest';
import { EventBus } from '../../src/engine/EventBus.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { workStep } from '../../src/world/RoadCrew.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { WeatherAndDisasterSystem, WEATHER_CATALOG } from '../../src/world/WeatherAndDisasterSystem.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import type { WorkOrder } from '../../src/schemas/index.ts';

const zone = WEATHER_CATALOG.rockfallZones.find(z => z.timber)!;
const graph = createHimalayanRoadGraphSampler();

it('rejects inspection when the trunk center is off the shelf but its tip can still obstruct the lane', () => {
  const road = graph.sampleSegment(zone.segmentId, zone.sNorm);
  const inspect = (side: number) => {
    const order: WorkOrder = { phase: 'inspection', distanceM: 15, seconds: 44.9, removed: 1 };
    workStep(order, 0.2, graph, zone, [{
      x: road.worldPos.x + road.right.x * side,
      y: road.worldPos.y + 0.27,
      z: road.worldPos.z + road.right.z * side,
    }], 0, false);
    return order;
  };
  expect(inspect(road.widthM / 2 + 2.4)).toMatchObject({ phase: 'clearance', removed: 0 });
  expect(inspect(road.widthM / 2 + 2.4 + zone.timber!.lengthM / 2)).toMatchObject({ phase: 'return' });
});

it('starts only on a storm approach, holds traffic, then lets stopped traffic move after crew clearance', () => {
  const p = graph.sampleSegment(zone.segmentId, zone.sNorm).worldPos;
  const approach = { ...p, x: p.x + 35 };
  const player = graph.sampleSegment('seg-main-03', 0.9);
  const bus = new EventBus();
  const system = new WeatherAndDisasterSystem({ scene: null, roadGraph: graph, originManager: new FloatingOriginManager(), eventBus: bus });
  // Seed returning traffic on Lower Gorge, outbound traffic farther up the actual
  // route. Isolate queue release from a second, unrelated head-on encounter.
  // Only fleet initialization is seeded: following gaps and motion use the game AI.
  const outbound = graph.findShortestRoute('seg-main-03', graph.getGraph().nodes.at(-1)!.id, new Set())!;
  const initialTrips = vi.spyOn(graph, 'findShortestRoute')
    .mockImplementationOnce(() => outbound)
    .mockImplementationOnce(() => [zone.segmentId]);
  const world = new LivingWorldEngine({ scene: null, roadGraph: graph, eventBus: bus, trafficCount: 10 });
  initialTrips.mockRestore();
  const state = () => system.getRockfallStates().find(s => s.id === zone.id)!;
  let reopeningAlerts = 0;
  bus.on('dispatcher:alert', a => {
    if (a.message.includes('passage reopened')) {
      expect(state().status).toBe('cleared');
      reopeningAlerts++;
    }
  });
  const stoppedAt = new Map<string, number>(), resumed = new Set<string>();
  let queuedPairs = 0, treeAlert = false;
  try {
    system.update(0.1, approach, approach, false);
    expect(state().status).toBe('dormant');
    system.setWeather('storm');
    system.update(0.1, p, p, false);
    expect(state().status).toBe('dormant'); // not sprung under the player
    system.update(0.1, approach, approach, false);
    expect(state().status).toBe('falling');
    expect(state().boulderPositions).toHaveLength(1);
    expect(state().timberRotation).toBeDefined();
    let clearedTicks = 0;
    for (let i=0; i<6000 && clearedTicks < 900 && resumed.size < 2; i++) {
      system.update(0.1, approach, approach, false);
      const current = state();
      const snaps = world.update({ dt: 0.1,
        playerPose: { segmentId:'seg-main-03', sNorm:0.9,worldPos:player.worldPos,lateralOffsetM:4 },
        vehicleTelemetry: { speedKmh:0, hornActive:false, cliffEdgeDistM:3, brakeHeatPct:0, airPressurePsi:115, immobilized:false },
        weather:system.getWeatherState(),rockfalls:system.getRockfallStates() });
      if (current.status !== 'cleared') {
        const held = snaps.aiVehicles.filter(a => a.segmentId === zone.segmentId && a.speedKmh < 0.2 &&
          (a.state === 'requesting_recovery' || a.state === 'waiting_blocked'));
        treeAlert ||= snaps.recentAlerts.some(a => a.message.includes('Fallen tree'));
        for (const a of held) stoppedAt.set(a.id, a.sNorm);
        if (held.some((a, i) => held.some((b, j) => j > i && b.direction === a.direction &&
            Math.abs(a.sNorm - b.sNorm) * graph.getSegmentActualLengthM(zone.segmentId) > 8 &&
            Math.abs(a.sNorm - b.sNorm) * graph.getSegmentActualLengthM(zone.segmentId) < 75))) {
          queuedPairs++;
        }
      } else {
        clearedTicks++;
        for (const a of snaps.aiVehicles) {
          const start = stoppedAt.get(a.id);
          if (start !== undefined && a.segmentId === zone.segmentId && a.speedKmh > 2 &&
              (a.sNorm - start) * a.direction > 0.002) resumed.add(a.id);
        }
      }
    }
    expect(state().status).toBe('cleared');
    expect(treeAlert).toBe(true);
    expect(reopeningAlerts).toBe(1);
    expect(queuedPairs).toBeGreaterThan(10); // separated same-direction vehicles, for over a second
    expect(resumed.size).toBeGreaterThanOrEqual(2);
  } finally {
    world.dispose();
    system.dispose();
  }
});
