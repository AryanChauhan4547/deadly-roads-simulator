import { createDefaultSaveGame, type SaveGameV1 } from '../schemas/save.ts';
import type { SaveManager } from '../storage/SaveManager.ts';

export type SessionJournal = Pick<SaveManager, 'load' | 'save' | 'reset' | 'dispose'>;

const START_HOUR = 21.5;

/** A practice session has no reference to IndexedDB or to the live career state. */
export class RainyNightPractice implements SessionJournal {
  private readonly initial: SaveGameV1;

  constructor(career: SaveGameV1) {
    const fresh = createDefaultSaveGame();
    this.initial = {
      ...fresh,
      selectedVehicleId: career.selectedVehicleId,
      selectedPreset: career.selectedPreset,
      mobileFpsMode: career.mobileFpsMode,
      accessibility: structuredClone(career.accessibility),
      vehicleCustomizations: structuredClone(career.vehicleCustomizations),
      weather: 'rain',
      worldTimeHours: START_HOUR,
    };
  }

  async load(): Promise<SaveGameV1> { return structuredClone(this.initial); }
  async reset(): Promise<SaveGameV1> { return this.load(); }
  async save(state: SaveGameV1): Promise<SaveGameV1> { return state; }
  async dispose(): Promise<void> {}
}
