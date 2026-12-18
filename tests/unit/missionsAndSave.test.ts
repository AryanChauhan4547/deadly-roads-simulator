import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import economyJson from '../../src/schemas/data/economy.json' with { type: 'json' };
import { passengerTiltLossMultiplier, purchaseGarageUpgrade } from '../../src/game/garageUpgrades.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { MissionManager } from '../../src/missions/MissionManager.ts';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  computeMissionRating,
  createDefaultSaveGame,
  createDefaultVehicleDamageState,
  validateAndMigrateSaveGame,
  type EconomyConfigSpec,
  type VehicleSpec,
  type VehicleTelemetry,
} from '../../src/schemas/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;

function getVehicleSpec(id: string): VehicleSpec {
  const spec = VEHICLES.find((v) => v.id === id);
  if (!spec) throw new Error(`Missing vehicle spec: ${id}`);
  return spec;
}

function makeTelemetry(overrides: Partial<VehicleTelemetry> = {}): VehicleTelemetry {
  return {
    vehicleId: 'garuda-k650',
    category: 'truck',
    driveHand: 'RHD',
    speedKmh: 20,
    rpm: 1400,
    powertrain: {
      driveDemand: 0.4, serviceBrakeDemand: 0, combustionTorqueNm: 660,
      tractiveEngineTorqueNm: 565, retarderEngineTorqueNm: 0, ratedTorqueNm: 2150,
    },
    gear: 3,
    lowRange: false,
    diffLock: false,
    awdEngaged: true,
    retarderActive: false,
    handbrake: false,
    headlights: false,
    turnSignal: 'none',
    hazardLights: false,
    wipersActive: false,
    hornActive: false,
    doorsOpen: false,
    throttle: 0.4,
    brake: 0,
    steerAngleRad: 0,
    pitchDeg: 2,
    rollDeg: 1,
    fuelPct: 90,
    brakeHeatPct: 12,
    airPressurePsi: 115,
    cliffEdgeDistM: 1.5,
    currentSurface: 'gravel',
    waterImmersionM: 0,
    slipRatio: 0,
    immobilized: false,
    damage: createDefaultVehicleDamageState(115),
    ...overrides,
  };
}

describe('MissionManager & SaveManager', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const truckSpec = getVehicleSpec('garuda-k650');
  const busSpec = getVehicleSpec('himachal-sherpa-420');

  it('completes cargo mission cleanly with S rating and degrades fragility on collisions', () => {
    const bus = new EventBus();
    const updates: string[] = [];
    bus.on('mission:updated', (s) => updates.push(s.status));

    const mgr = new MissionManager(roadGraph, bus);
    const startState = mgr.startMission('mission-baltal-supply-run', truckSpec);
    expect(startState.status).toBe('active');
    expect(startState.cargoIntegrityPct).toBe(100);

    const startNode = roadGraph.getNode('node-baltal-depot')!;
    const summitNode = roadGraph.getNode('node-summit-village')!;

    // Smooth driving tick
    mgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 22 }), 0);

    // Impact reduces cargo integrity according to cargoFragility (0.65)
    const afterHit = mgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 18 }), 8800);
    expect(afterHit.collisions).toBe(1);
    expect(afterHit.cargoIntegrityPct).toBeLessThan(100);

    // Arrive cleanly in a fresh run -> S rating
    const cleanMgr = new MissionManager(roadGraph);
    cleanMgr.startMission('mission-baltal-supply-run', truckSpec);
    cleanMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 15 }), 0);
    const completed = cleanMgr.update(
      0.25,
      { ...summitNode.position, x: summitNode.position.x + 5 },
      makeTelemetry({ speedKmh: 3.5 }),
      0,
    );

    expect(completed.status).toBe('completed');
    expect(completed.rating).toBe('S');
    expect(completed.earnedCredits).toBe(Math.round(1800 * 1.25));
    expect(updates.length).toBeGreaterThanOrEqual(2);

    // Catastrophic repeated impacts fail cargo mission
    const failMgr = new MissionManager(roadGraph);
    failMgr.startMission('mission-baltal-supply-run', truckSpec);
    let failState = failMgr.getState();
    for (let i = 0; i < 6 && failState.status === 'active'; i++) {
      failState = failMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 25 }), 35000);
      failMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 25 }), 0);
    }
    expect(failState.status).toBe('failed');
    expect(failState.cargoIntegrityPct).toBe(0);
    expect(failState.earnedCredits).toBe(0);
  });

  it('handles passenger multi-stop boarding/alighting, comfort & panic levels, and S/A/B/C ratings', () => {
    const mgr = new MissionManager(roadGraph);
    const initial = mgr.startMission('mission-zoji-ridge-express', busSpec);
    expect(initial.status).toBe('active');
    expect(initial.aboardPassengers).toBe(0);
    expect(initial.panicLevel).toBe('calm');

    const stop0 = roadGraph.getNode('node-baltal-depot')!;
    const stop1 = roadGraph.getNode('node-mid-shelter')!;
    const stop2 = roadGraph.getNode('node-summit-village')!;

    // Board at origin stop 0 (speed < 4 km/h)
    const service = (position: typeof stop0.position) => {
      const bus = makeTelemetry({ category: 'bus', vehicleId: busSpec.id, speedKmh: 0, doorsOpen: true });
      const before = mgr.getState();
      for (let i = 0; i < 6; i++) mgr.update(0.25,position,{...bus,doorsOpen:false},0);
      expect(mgr.getState().aboardPassengers).toBe(before.aboardPassengers);
      for (let i = 0; i < 78; i++) mgr.update(0.25,position,bus,0);
      return mgr.getState();
    };
    const afterBoard = service(stop0.position);
    expect(afterBoard.stopsCompleted).toBe(1);
    expect(afterBoard.currentStopIdx).toBe(1);
    expect(afterBoard.aboardPassengers).toBe(26);
    const evacuation = new MissionManager(roadGraph);
    evacuation.restoreMission(afterBoard);
    evacuation.evacuate();
    expect(evacuation.getState()).toMatchObject({evacuated:26, aboardPassengers:0, riders:[], status:'failed'});

    // Harsh braking and cliff-edge driving lowers comfort & escalates panic
    let scared = afterBoard;
    for (let i = 0; i < 30; i++) {
      scared = mgr.update(
        0.2,
        { x: stop0.position.x, y: stop0.position.y, z: stop0.position.z + 100 },
        makeTelemetry({
          category: 'bus',
          vehicleId: busSpec.id,
          speedKmh: 28,
          brake: 0.9,
          cliffEdgeDistM: 0.25,
          rollDeg: 24,
        }),
        0,
      );
    }
    expect(scared.passengerComfortPct).toBeLessThan(70);
    expect(scared.panicLevel).toBe('terrified');

    // Intermediate stop at Chorten Tea-House Shelter
    const midStop = service(stop1.position);
    expect(new Set(midStop.riders?.map(r => r.seat)).size).toBe(26);
    expect(midStop.riders?.filter(r => r.ticket.startsWith(stop1.id))).toHaveLength(13);
    expect(midStop.stopsCompleted).toBe(2);
    expect(midStop.currentStopIdx).toBe(2);
    expect(midStop.aboardPassengers).toBe(26);

    // Final alighting at Gompa Summit Village
    const finished = service(stop2.position);
    expect(finished.status).toBe('completed');
    expect(finished.stopsCompleted).toBe(3);
    expect(mgr.takeReward()).toBe(finished.earnedCredits);
    expect(mgr.takeReward()).toBe(0);
    expect(finished.aboardPassengers).toBe(0);
    expect(['A', 'B', 'C']).toContain(finished.rating);

    // Verify S / A / B / C rating tiers explicitly
    expect(computeMissionRating(300, 480, 98, 0, 0)).toBe('S');
    expect(computeMissionRating(490, 480, 84, 0, 2)).toBe('A');
    expect(computeMissionRating(520, 480, 74, 1, 0)).toBe('B');
    expect(computeMissionRating(900, 480, 50, 2, 3)).toBe('C');
  });

  it('persists and migrates SaveGameV1 via SaveManager and fake-indexeddb', async () => {
    const dbName = `deadly-roads-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const store1 = new IndexedDbStore(dbName);
    const saveMgr1 = new SaveManager(store1, 'test-slot');

    // Initial load returns default SaveGameV1
    const initial = await saveMgr1.load();
    expect(initial.schemaVersion).toBe(1);
    expect(initial.credits).toBe(2500);
    expect(initial.selectedVehicleId).toBe('garuda-k650');

    // Persist modified state
    const updated = {
      ...initial,
      credits: 4850,
      selectedVehicleId: 'himachal-sherpa-420',
      weather: 'rain' as const,
      completedMissionIds: ['mission-baltal-supply-run'],
      bestMissionRatings: { 'mission-baltal-supply-run': 'S' as const },
      vehicleFuelPct: {
        ...initial.vehicleFuelPct,
        'himachal-sherpa-420': 64.5,
      },
    };
    await saveMgr1.save(updated);
    await saveMgr1.dispose();

    // Read back with a fresh SaveManager / IndexedDbStore instance
    const store2 = new IndexedDbStore(dbName);
    const saveMgr2 = new SaveManager(store2, 'test-slot');
    const loaded = await saveMgr2.load();

    expect(loaded.credits).toBe(4850);
    expect(loaded.selectedVehicleId).toBe('himachal-sherpa-420');
    expect(loaded.weather).toBe('rain');
    expect(loaded.completedMissionIds).toEqual(['mission-baltal-supply-run']);
    expect(loaded.bestMissionRatings['mission-baltal-supply-run']).toBe('S');
    expect(loaded.vehicleFuelPct['himachal-sherpa-420']).toBeCloseTo(64.5, 2);

    const resetState = await saveMgr2.reset();
    expect(resetState.credits).toBe(2500);
    await saveMgr2.dispose();
  });

  const catalog = (economyJson as EconomyConfigSpec).upgrades;
  const bolsters = catalog.find((upgrade) => upgrade.id === 'coach_seat_bolsters')!;

  it('sells a kit only to a bus with enough credits, exactly once, without changing other vehicles', () => {
    const save = createDefaultSaveGame();
    expect(bolsters.costCredits).toBe(1050);
    expect(purchaseGarageUpgrade(save, truckSpec, bolsters)).toBe(false);
    expect(save.credits).toBe(2500);
    save.credits = bolsters.costCredits - 1;
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(false);
    expect(save.credits).toBe(1049);
    expect(save.vehicleCustomizations[busSpec.id].installedUpgrades).toEqual([]);
    save.credits = bolsters.costCredits;
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(true);
    expect(save.credits).toBe(0);
    save.credits = 2000;
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(false);
    expect(save.credits).toBe(2000);
    expect(save.vehicleCustomizations[busSpec.id].installedUpgrades).toEqual([bolsters.id]);
    expect(save.vehicleCustomizations[truckSpec.id].installedUpgrades).toEqual([]);
    expect(passengerTiltLossMultiplier('truck', [bolsters.id], catalog)).toBe(1);
  });

  it('allows a zero-balance driver to earn the kit by completing the passenger service', () => {
    const manager = new MissionManager(roadGraph);
    manager.startMission('mission-zoji-ridge-express', busSpec);
    const save = createDefaultSaveGame();
    save.credits = 0;
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(false);
    const parked = makeTelemetry({ category: 'bus', vehicleId: busSpec.id, speedKmh: 0, doorsOpen: true });
    for (const stopId of manager.getActiveSpec().stopNodeIds) {
      const stop = roadGraph.getNode(stopId)!;
      for (let tick = 0; tick < 78; tick++) manager.update(0.25, stop.position, parked, 0);
    }
    expect(manager.getState().status).toBe('completed');
    save.credits += manager.takeReward();
    const earned = save.credits;
    expect(earned).toBeGreaterThanOrEqual(bolsters.costCredits);
    expect(manager.takeReward()).toBe(0);
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(true);
    expect(save.credits).toBe(earned - bolsters.costCredits);
  });

  it('snapshots the balance and equipment together and reloads the actual paid-up seat effect', async () => {
    const db = 'garage-bolsters-test';
    const manager = new SaveManager(new IndexedDbStore(db));
    const save = await manager.load();
    // The garage purchase can happen while a previous autosave is still writing.
    const previousWrite = manager.save(save);
    expect(purchaseGarageUpgrade(save, busSpec, bolsters)).toBe(true);
    const purchaseWrite = manager.save(save);
    const [oldSnapshot] = await Promise.all([previousWrite, purchaseWrite]);
    expect(oldSnapshot.credits).toBe(2500);
    expect(oldSnapshot.vehicleCustomizations[busSpec.id].installedUpgrades).toEqual([]);
    await manager.dispose();
    const reopened = new SaveManager(new IndexedDbStore(db));
    const loaded = await reopened.load();
    expect(loaded.credits).toBe(1450);
    expect(loaded.vehicleCustomizations[busSpec.id].installedUpgrades).toEqual([bolsters.id]);
    expect(passengerTiltLossMultiplier('bus', loaded.vehicleCustomizations[busSpec.id].installedUpgrades, catalog)).toBe(0.75);
    expect(purchaseGarageUpgrade(loaded, busSpec, bolsters)).toBe(false);
    expect(loaded.credits).toBe(1450);
    await reopened.dispose();
  });

  it('reduces only occupied-seat roll/pitch loss, not hard braking, cliff fear or collisions', () => {
    function compare(equipped: boolean, t: Partial<VehicleTelemetry>, impact = 0, board = true) {
      const manager = new MissionManager(roadGraph);
      manager.startMission('mission-zoji-ridge-express', busSpec);
      manager.setPassengerTiltLossMultiplier(passengerTiltLossMultiplier(
        'bus', equipped ? [bolsters.id] : [], catalog,
      ));
      const stop = roadGraph.getGraph().nodes.find((n) => n.id === manager.getActiveSpec().startNodeId)!;
      const still = makeTelemetry({ category: 'bus', vehicleId: busSpec.id, speedKmh: 0, doorsOpen: true });
      for (let n = 0; board && n < 3; n++) manager.update(0.25, stop.position, still, 0);
      expect(manager.getState().aboardPassengers).toBe(board ? 1 : 0);
      const state = manager.update(0.25, stop.position,
        makeTelemetry({ category: 'bus', vehicleId: busSpec.id, ...t }), impact);
      return { loss: 100 - state.passengerComfortPct, panic: state.panicLevel };
    }
    const lean = { rollDeg: 24, pitchDeg: 23 };
    const stock = compare(false, lean);
    const equipped = compare(true, lean);
    expect(stock.loss).toBeGreaterThan(0);
    expect(equipped.loss).toBeCloseTo(stock.loss * 0.75, 10);
    expect(equipped.panic).toBe(stock.panic); // A high roll must still trigger the fright warning.
    expect(compare(true, lean, 0, false)).toEqual(compare(false, lean, 0, false));
    for (const hazard of [{ brake: 1 }, { cliffEdgeDistM: 0.1 }]) {
      const loss = compare(false, hazard).loss;
      expect(loss).toBeGreaterThan(0);
      expect(compare(true, hazard).loss).toBe(loss);
    }
    expect(compare(true, {}, 8000)).toEqual(compare(false, {}, 8000));
    expect(compare(true, { ...lean, brake: 1, cliffEdgeDistM: 0.1 }, 8000).loss).toBeCloseTo(
      compare(false, { ...lean, brake: 1, cliffEdgeDistM: 0.1 }, 8000).loss - stock.loss * 0.25, 10,
    );
  });

  it('validates and migrates SaveGameV1 payloads safely', () => {
    expect(validateAndMigrateSaveGame(null)).toBeNull();
    expect(validateAndMigrateSaveGame('invalid')).toBeNull();
    expect(validateAndMigrateSaveGame({ schemaVersion: 99, credits: 100 })).toBeNull();

    const base = createDefaultSaveGame();
    const partial = {
      schemaVersion: 1,
      credits: 9999,
      accessibility: { highContrastHud: true },
      playerPose: {
        worldPos: { x: 12, y: 3000, z: 1500 },
        segmentId: 'seg-alt-ridge',
      },
    };

    const migrated = validateAndMigrateSaveGame(partial);
    expect(migrated).not.toBeNull();
    expect(migrated!.credits).toBe(9999);
    expect(migrated!.accessibility.highContrastHud).toBe(true);
    expect(migrated!.accessibility.uiScale).toBe(base.accessibility.uiScale);
    expect(migrated!.playerPose.segmentId).toBe('seg-alt-ridge');
    expect(migrated!.playerPose.worldPos.z).toBe(1500);
    expect(migrated!.vehicleHealth['garuda-k650'].overallPct).toBe(100);
  });
});
