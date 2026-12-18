/**
 * Script de migration complète SQLite -> PostgreSQL (Cloud SQL / Supabase / Neon / Render).
 *
 * Supporte automatiquement :
 *   - Cloud SQL (SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME)
 *   - PostgreSQL externe via DATABASE_URL
 *
 * Usage :
 *   npm run db:migrate --workspace=la-mappe-server
 *   DB_PATH="./data/la-mappe.db" npm run db:migrate --workspace=la-mappe-server
 *
 * Idempotent : peut être relancé sans dupliquer les lignes (ON CONFLICT DO UPDATE).
 */
import {
  EXPECTED_POSTGRES_TABLES,
  runSqliteToPostgresMigration,
} from '../src/db/migrateSqliteToPg.js';

runSqliteToPostgresMigration()
  .then((summary) => {
    if (summary.skippedSqlite) {
      console.log(
        `Schéma PostgreSQL vérifié (${summary.verifiedTables}/${EXPECTED_POSTGRES_TABLES.length} tables prêtes) ; aucune base SQLite locale à transférer.`,
      );
    } else {
      console.log(
        `Migration terminée (${summary.verifiedTables}/${EXPECTED_POSTGRES_TABLES.length} tables) : ${summary.users} utilisateurs, ${summary.stats} stats, ${summary.matchHistory} matchs historiques, ${summary.friendships} amitiés, ${summary.tournaments} tournois, ${summary.cloudFriendLinks} liens amis cloud transférés.`,
      );
    }
  })
  .catch((err) => {
    console.error('Échec de la migration SQLite -> PostgreSQL :', err);
    process.exit(1);
  });
