import { SqliteStore, type SqliteStoreOptions } from './sqliteStore.js';
import type { PersistenceStore } from './types.js';

export * from './types.js';
export { SqliteStore } from './sqliteStore.js';

let store: PersistenceStore | null = null;

/**
 * Returns the process-wide persistence store, lazily creating a SQLite store on
 * first use. The DB file/dir is created on demand (see SqliteStore).
 *
 * Tests/smoke runs can inject a custom store (e.g. an in-memory one) via
 * {@link setStore} or {@link initStore} before anything touches it.
 */
export function getStore(): PersistenceStore {
  if (!store) {
    store = new SqliteStore();
  }
  return store;
}

/** Explicitly initialize the store (e.g. with `:memory:` for tests). */
export function initStore(options: SqliteStoreOptions = {}): PersistenceStore {
  store = new SqliteStore(options);
  return store;
}

/** Inject any PersistenceStore implementation (tests / future backends). */
export function setStore(custom: PersistenceStore): void {
  store = custom;
}
