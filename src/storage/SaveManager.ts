import {
  createDefaultSaveGame,
  validateAndMigrateSaveGame,
  type SaveGameV1,
} from '../schemas/index.ts';
import { IndexedDbStore } from './IndexedDbStore.ts';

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
    return createDefaultSaveGame();
  }

  public async save(state: SaveGameV1): Promise<SaveGameV1> {
    const stamped: SaveGameV1 = {
      // Freeze nested equipment as well as the matching credit balance before async storage.
      ...structuredClone(state),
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
