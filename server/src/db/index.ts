import { PostgresStore, type PgConnectionInput } from './postgresStore.js';
import { SqliteStore, type SqliteStoreOptions } from './sqliteStore.js';
import type { PersistenceStore } from './types.js';

export * from './types.js';
export { SqliteStore } from './sqliteStore.js';
export { PostgresStore } from './postgresStore.js';

let store: PersistenceStore | null = null;
let backendKind: 'postgres' | 'sqlite' = 'sqlite';

/**
 * Retourne le store actif. Par défaut, utilise SQLite local si `initStoreAsync`
 * n'a pas encore été appelé.
 */
export function getStore(): PersistenceStore {
  if (!store) {
    store = new SqliteStore();
    backendKind = 'sqlite';
  }
  return store;
}

export function getStoreKind(): 'postgres' | 'sqlite' {
  return backendKind;
}

export function resolvePostgresConnectionInput(): PgConnectionInput | null {
  const sqlHost = process.env.SQL_HOST?.trim();
  const sqlDbName = process.env.SQL_DB_NAME?.trim();
  const sqlUser = process.env.SQL_USER?.trim();
  const sqlPassword = process.env.SQL_PASSWORD ?? '';

  if (sqlHost && sqlDbName && sqlUser) {
    return {
      host: sqlHost,
      user: sqlUser,
      password: sqlPassword,
      database: sqlDbName,
      ssl: false,
      manageSchema: false,
    };
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return databaseUrl;
  }

  return null;
}

/**
 * Sélectionne automatiquement Cloud SQL (SQL_*), PostgreSQL externe (DATABASE_URL),
 * sinon SQLite local (aucune config requise en développement hors cloud).
 */
export async function initStoreAsync(
  options: SqliteStoreOptions = {},
): Promise<{ store: PersistenceStore; kind: 'postgres' | 'sqlite' }> {
  const pgConfig = resolvePostgresConnectionInput();
  if (pgConfig) {
    const pgStore = new PostgresStore(pgConfig);
    await pgStore.init();
    store = pgStore;
    backendKind = 'postgres';
    return { store, kind: 'postgres' };
  }

  const sqlite = new SqliteStore(options);
  store = sqlite;
  backendKind = 'sqlite';
  return { store, kind: 'sqlite' };
}

/** Initialise explicitement SQLite (pratique pour les tests `:memory:`). */
export function initStore(options: SqliteStoreOptions = {}): PersistenceStore {
  store = new SqliteStore(options);
  backendKind = 'sqlite';
  return store;
}

/** Injecte un store personnalisé (tests / autres backends). */
export function setStore(custom: PersistenceStore): void {
  store = custom;
}
