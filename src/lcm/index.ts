import type Database from 'better-sqlite3';
import { loadLcmConfig, LcmConfig } from './config.js';
import { runLcmMigrations } from './schema.js';
import { createStore, LcmStore } from './store.js';

export { LcmConfig } from './config.js';
export type {
  LcmStore,
  LcmMessage,
  LcmSummary,
  LcmContextItem,
} from './store.js';
export { assembleContext, AssembledContext } from './assembler.js';
export { runCompaction } from './compaction.js';
export {
  handleLcmToolRequest,
  LcmToolRequest,
  LcmToolResponse,
} from './tools.js';

let _config: LcmConfig | null = null;
let _store: LcmStore | null = null;

export function initLcm(db: Database.Database): void {
  runLcmMigrations(db);
  _config = loadLcmConfig();
  _store = createStore(db);
}

export function getLcmConfig(): LcmConfig {
  if (!_config) throw new Error('LCM not initialized. Call initLcm() first.');
  return _config;
}

export function getLcmStore(): LcmStore {
  if (!_store) throw new Error('LCM not initialized. Call initLcm() first.');
  return _store;
}

export function isLcmEnabled(): boolean {
  return _config?.enabled ?? false;
}
