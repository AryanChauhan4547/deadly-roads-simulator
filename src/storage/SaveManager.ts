import {
  createDefaultSaveGame,
  validateAndMigrateSaveGame,
  type SaveGameV1,
} from '../schemas/index.ts';
import { IndexedDbStore } from './IndexedDbStore.ts';
import { detectInitialPreset, probeRendererName } from '../engine/adaptiveQuality.ts';

export const PRIMARY_SAVE_KEY = 'primary-save';

export class SaveManager {
  private readonly store: IndexedDbStore;
  private readonly saveKey: string;

  constructor(store: IndexedDbStore = new IndexedDbStore(), saveKey = PRIMARY_SAVE_KEY) {
    this.store = store;
    this.saveKey = saveKey;
  }

  public async load(): Promise<SaveGameV1> {
    const raw = await this.store.get<unknown>(this.saveKey);
    const migrated = validateAndMigrateSaveGame(raw);
    if (migrated) {
      return migrated;
    }
    const fresh = createDefaultSaveGame();
    // First run: integrated-GPU/Safari starts at the smooth tier, not High.
    if (typeof navigator !== 'undefined') {
      fresh.selectedPreset = detectInitialPreset({
        userAgent: navigator.userAgent,
        renderer: probeRendererName(),
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
      });
    }
    return fresh;
  }

  public async save(state: SaveGameV1): Promise<SaveGameV1> {
    const stamped: SaveGameV1 = {
      ...state,
      schemaVersion: 1,
      savedAtIso: new Date().toISOString(),
    };
    await this.store.put(this.saveKey, stamped);
    return stamped;
  }

  public async reset(): Promise<SaveGameV1> {
    const fresh = createDefaultSaveGame();
    await this.store.put(this.saveKey, fresh);
    return fresh;
  }

  public async dispose(): Promise<void> {
    await this.store.close();
  }
}
