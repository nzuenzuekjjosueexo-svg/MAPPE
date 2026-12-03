/**
 * [MODIF] Script de migration des données SQLite -> PostgreSQL (Supabase / Neon).
 *
 * Usage :
 *   DATABASE_URL="postgresql://..." DB_PATH="./data/la-mappe.db" npx tsx scripts/migrate-sqlite-to-pg.ts
 *
 * Idempotent : peut être relancé sans dupliquer les lignes (ON CONFLICT DO UPDATE).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { PostgresStore, buildPgPoolConfig } from '../src/db/postgresStore.js';

const { Pool } = pg;

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('Erreur : définissez la variable DATABASE_URL avant de lancer la migration.');
    process.exit(1);
  }

  const sqlitePath =
    process.env.DB_PATH?.trim() || path.resolve(process.cwd(), 'data', 'la-mappe.db');

  if (!existsSync(sqlitePath)) {
    console.error(`Fichier SQLite introuvable : ${sqlitePath}`);
    process.exit(1);
  }

  // Initialise le schéma côté PostgreSQL si nécessaire.
  const pgStore = new PostgresStore(databaseUrl);
  await pgStore.init();
  await pgStore.close();

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = new Pool(buildPgPoolConfig(databaseUrl));

  try {
    const users = sqlite
      .prepare(
        'SELECT user_id, display_name, device_token, username, password_hash, created_at, last_seen, card_back, preferred_table_theme, skin FROM users',
      )
      .all() as Array<Record<string, unknown>>;

    const stats = sqlite
      .prepare(
        'SELECT user_id, games_played, wins, losses, triple7_wins, dump_all_wins, elo, xp, level, trophies FROM stats',
      )
      .all() as Array<Record<string, unknown>>;

    const tournaments = sqlite
      .prepare(
        'SELECT id, name, format, status, created_by, max_players, players_per_match, champion_user_id, created_at, updated_at FROM tournaments',
      )
      .all() as Array<Record<string, unknown>>;

    const tournamentPlayers = sqlite
      .prepare(
        'SELECT tournament_id, user_id, display_name, seed, eliminated, points FROM tournament_players',
      )
      .all() as Array<Record<string, unknown>>;

    const matches = sqlite
      .prepare(
        'SELECT id, tournament_id, round, slot, status, room_code, winner_user_id, players_json, created_at, reported_at FROM matches',
      )
      .all() as Array<Record<string, unknown>>;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const u of users) {
        await client.query(
          `INSERT INTO users (
            user_id, display_name, device_token, username, password_hash,
            created_at, last_seen, card_back, preferred_table_theme, skin
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (user_id) DO UPDATE SET
            display_name = EXCLUDED.display_name,
            device_token = EXCLUDED.device_token,
            username = EXCLUDED.username,
            password_hash = EXCLUDED.password_hash,
            last_seen = EXCLUDED.last_seen,
            card_back = EXCLUDED.card_back,
            preferred_table_theme = EXCLUDED.preferred_table_theme,
            skin = EXCLUDED.skin`,
          [
            u.user_id,
            u.display_name,
            u.device_token,
            u.username,
            u.password_hash,
            Number(u.created_at),
            Number(u.last_seen),
            u.card_back,
            u.preferred_table_theme,
            u.skin,
          ],
        );
      }

      for (const s of stats) {
        await client.query(
          `INSERT INTO stats (
            user_id, games_played, wins, losses, triple7_wins, dump_all_wins,
            elo, xp, level, trophies
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (user_id) DO UPDATE SET
            games_played = EXCLUDED.games_played,
            wins = EXCLUDED.wins,
            losses = EXCLUDED.losses,
            triple7_wins = EXCLUDED.triple7_wins,
            dump_all_wins = EXCLUDED.dump_all_wins,
            elo = EXCLUDED.elo,
            xp = EXCLUDED.xp,
            level = EXCLUDED.level,
            trophies = EXCLUDED.trophies`,
          [
            s.user_id,
            Number(s.games_played),
            Number(s.wins),
            Number(s.losses),
            Number(s.triple7_wins),
            Number(s.dump_all_wins),
            Number(s.elo),
            Number(s.xp),
            Number(s.level),
            Number(s.trophies),
          ],
        );
      }

      for (const t of tournaments) {
        await client.query(
          `INSERT INTO tournaments (
            id, name, format, status, created_by, max_players,
            players_per_match, champion_user_id, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            status = EXCLUDED.status,
            champion_user_id = EXCLUDED.champion_user_id,
            updated_at = EXCLUDED.updated_at`,
          [
            t.id,
            t.name,
            t.format,
            t.status,
            t.created_by,
            Number(t.max_players),
            Number(t.players_per_match),
            t.champion_user_id,
            Number(t.created_at),
            Number(t.updated_at),
          ],
        );
      }

      for (const tp of tournamentPlayers) {
        await client.query(
          `INSERT INTO tournament_players (
            tournament_id, user_id, display_name, seed, eliminated, points
          ) VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (tournament_id, user_id) DO UPDATE SET
            display_name = EXCLUDED.display_name,
            seed = EXCLUDED.seed,
            eliminated = EXCLUDED.eliminated,
            points = EXCLUDED.points`,
          [
            tp.tournament_id,
            tp.user_id,
            tp.display_name,
            Number(tp.seed),
            Boolean(tp.eliminated),
            Number(tp.points),
          ],
        );
      }

      for (const m of matches) {
        await client.query(
          `INSERT INTO matches (
            id, tournament_id, round, slot, status, room_code,
            winner_user_id, players_json, created_at, reported_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            room_code = EXCLUDED.room_code,
            winner_user_id = EXCLUDED.winner_user_id,
            reported_at = EXCLUDED.reported_at`,
          [
            m.id,
            m.tournament_id,
            Number(m.round),
            Number(m.slot),
            m.status,
            m.room_code,
            m.winner_user_id,
            m.players_json,
            Number(m.created_at),
            m.reported_at !== null ? Number(m.reported_at) : null,
          ],
        );
      }

      await client.query('COMMIT');
      console.log(
        `Migration terminée : ${users.length} utilisateurs, ${stats.length} stats, ${tournaments.length} tournois, ${matches.length} matchs transférés.`,
      );
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Échec de la migration SQLite -> PostgreSQL :', err);
  process.exit(1);
});
