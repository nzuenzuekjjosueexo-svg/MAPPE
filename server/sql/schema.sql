-- [MODIF] Schéma PostgreSQL complet pour La Mappe (compatible Supabase / Neon / Render Postgres).
-- À exécuter UNE SEULE FOIS dans l'éditeur SQL de Supabase ou Neon.

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  device_token TEXT NOT NULL UNIQUE,
  username TEXT,
  password_hash TEXT,
  created_at BIGINT NOT NULL,
  last_seen BIGINT NOT NULL,
  card_back TEXT NOT NULL DEFAULT 'classique',
  preferred_table_theme TEXT,
  skin TEXT NOT NULL DEFAULT 'aucun'
);

-- Unicité insensible à la casse pour les comptes enregistrés (remplace COLLATE NOCASE de SQLite).
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON users (LOWER(username))
  WHERE username IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_device_token
  ON users (device_token);

CREATE TABLE IF NOT EXISTS stats (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  triple7_wins INTEGER NOT NULL DEFAULT 0,
  dump_all_wins INTEGER NOT NULL DEFAULT 0,
  elo INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  trophies INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_stats_leaderboard
  ON stats (trophies DESC, elo DESC, wins DESC, games_played DESC);

CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  format TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT NOT NULL,
  max_players INTEGER NOT NULL,
  players_per_match INTEGER NOT NULL,
  champion_user_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tournaments_status
  ON tournaments (status, created_at);

CREATE TABLE IF NOT EXISTS tournament_players (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  seed INTEGER NOT NULL,
  eliminated BOOLEAN NOT NULL DEFAULT FALSE,
  points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  status TEXT NOT NULL,
  room_code TEXT,
  winner_user_id TEXT,
  players_json TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  reported_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_matches_tournament
  ON matches (tournament_id, round, slot);
