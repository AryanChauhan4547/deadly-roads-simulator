import { describe, expect, it } from 'vitest';
import { RainyNightPractice } from '../../src/game/RainyNightPractice.ts';
import { createDefaultSaveGame } from '../../src/schemas/save.ts';

describe('Rainy Night Practice', () => {
  it('keeps the chosen rig, paint, accessibility and graphics but starts fresh at the depot', async () => {
    const career = createDefaultSaveGame();
    career.selectedVehicleId = 'himachal-sherpa-420';
    career.selectedPreset = 'Medium';
    career.mobileFpsMode = 30;
    career.weather = 'fog';
    career.worldTimeHours = 7;
    career.vehicleFuelPct[career.selectedVehicleId] = 3;
    career.playerPose.sNorm = 0.7;
    career.playerPose.immobilized = true;
    career.credits = 15;
    career.vehicleCustomizations[career.selectedVehicleId].driveHand = 'LHD';
    career.accessibility.highContrastHud = true;
    const session = new RainyNightPractice(career);
    const state = await session.load();
    expect(state).toMatchObject({
      selectedVehicleId: career.selectedVehicleId,
      selectedPreset: 'Medium', mobileFpsMode: 30,
      weather: 'rain', worldTimeHours: 21.5,
      playerPose: { segmentId: 'seg-main-01', immobilized: false },
      accessibility: { highContrastHud: true },
    });
    expect(state.vehicleFuelPct[state.selectedVehicleId]).toBe(100);
    expect(state.vehicleCustomizations[state.selectedVehicleId].driveHand).toBe('LHD');
    expect(state.activeMissionSnapshot?.status).not.toBe('active');
    expect(state.playerPose.sNorm).not.toBe(career.playerPose.sNorm);
    expect(state.credits).not.toBe(career.credits);
  });

  it('never mutates the career, including nested options, on edits, autosave or reset', async () => {
    const career = createDefaultSaveGame();
    const before = structuredClone(career);
    const preview = new RainyNightPractice(career);
    const state = await preview.load();
    state.selectedPreset = 'Low';
    state.weather = 'storm';
    state.vehicleCustomizations[state.selectedVehicleId].paintHex = '#102030';
    state.accessibility.reducedCameraShake = !state.accessibility.reducedCameraShake;
    state.credits = 0;
    await preview.save(state);
    await preview.dispose();
    expect(career).toEqual(before);
    const reset = await preview.reset();
    expect(reset.weather).toBe('rain');
    expect(reset.vehicleCustomizations).toEqual(before.vehicleCustomizations);
    expect(reset.accessibility).toEqual(before.accessibility);
    expect(career).toEqual(before);
  });
});
