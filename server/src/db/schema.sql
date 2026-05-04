-- CCG Game Database Schema

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('creature','spell','artifact')),
  cost INTEGER NOT NULL DEFAULT 1,
  attack INTEGER DEFAULT 0,
  defense INTEGER DEFAULT 0,
  hp INTEGER DEFAULT 0,
  effect_key TEXT,
  effect_params TEXT,
  description TEXT,
  rarity TEXT NOT NULL DEFAULT 'common' CHECK(rarity IN ('common','rare','epic','legendary')),
  image_url TEXT
);

CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  created_at INTEGER DEFAULT (strftime('%s','now')),
  updated_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS deck_cards (
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 3),
  PRIMARY KEY (deck_id, card_id)
);

CREATE TABLE IF NOT EXISTS game_logs (
  id TEXT PRIMARY KEY,
  player1_id TEXT REFERENCES users(id),
  player2_id TEXT REFERENCES users(id),
  winner_id TEXT REFERENCES users(id),
  turns INTEGER DEFAULT 0,
  log_data TEXT,
  played_at INTEGER DEFAULT (strftime('%s','now'))
);
