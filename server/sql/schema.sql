-- Schéma PostgreSQL complet pour La Mappe (compatible Cloud SQL / Supabase / Neon / Render Postgres).
-- Idempotent : peut être exécuté sans perte de données.

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  player_tag TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  device_token TEXT NOT NULL UNIQUE,
  username TEXT,
  password_hash TEXT,
  firebase_uid TEXT,
  email TEXT,
  created_at BIGINT NOT NULL,
  last_seen BIGINT NOT NULL,
  card_back TEXT NOT NULL DEFAULT 'classique',
  preferred_table_theme TEXT,
  skin TEXT NOT NULL DEFAULT 'aucun',
  avatar_url TEXT,
  name_style TEXT NOT NULL DEFAULT 'classique',
  player_title TEXT NOT NULL DEFAULT 'aucun',
  avatar_frame TEXT NOT NULL DEFAULT 'aucun',
  battle_banner TEXT NOT NULL DEFAULT 'classique',
  battle_stat TEXT NOT NULL DEFAULT 'trophies',
  trick_fx TEXT NOT NULL DEFAULT 'classique',
  achievements_json TEXT NOT NULL DEFAULT '[]',
  purchased_cosmetics_json TEXT NOT NULL DEFAULT '[]',
  banned_until BIGINT,
  ban_reason TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_player_tag
  ON users (player_tag)
  WHERE player_tag IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON users (LOWER(username))
  WHERE username IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
  ON users (firebase_uid)
  WHERE firebase_uid IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email))
  WHERE email IS NOT NULL;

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
  trophies INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  best_win_streak INTEGER NOT NULL DEFAULT 0,
  kora_wins INTEGER NOT NULL DEFAULT 0,
  daily_quests_json TEXT,
  coins INTEGER NOT NULL DEFAULT 0,
  shards INTEGER NOT NULL DEFAULT 0,
  economy_json TEXT NOT NULL DEFAULT '{}',
  season_state_json TEXT NOT NULL DEFAULT '{}',
  daily_rewards_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_stats_leaderboard
  ON stats (trophies DESC, elo DESC, wins DESC, games_played DESC);

CREATE TABLE IF NOT EXISTS match_history (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  played_at BIGINT NOT NULL,
  win_reason TEXT,
  winner_user_id TEXT,
  special_move_kind TEXT,
  participants_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_history_participants (
  match_id TEXT NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  played_at BIGINT NOT NULL,
  PRIMARY KEY (match_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_mhp_user_played
  ON match_history_participants (user_id, played_at DESC);

CREATE TABLE IF NOT EXISTS friendships (
  user_low TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (user_low, user_high)
);

CREATE INDEX IF NOT EXISTS idx_friendships_high
  ON friendships (user_high, status);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  room_code TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_target
  ON reports (target_id, created_at DESC);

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

CREATE TABLE IF NOT EXISTS player_ai_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  profile_json TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_friend_links (
  owner_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  friend_tag TEXT NOT NULL,
  friend_name TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (owner_user_id, friend_tag)
);

CREATE INDEX IF NOT EXISTS idx_cloud_friend_links_tag
  ON cloud_friend_links (friend_tag);
