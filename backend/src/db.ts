import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';

export type MatchFormat = 'BLITZ' | 'T10' | 'T20' | 'ODI';
export type MatchSource = 'simulated' | 'official' | 'cricsheet' | 'cricinfo-rss';
export type MatchStatus = 'upcoming' | 'active' | 'completed';

export const DEFAULT_SQUADS = {
  mi: [
    'R. Sharma',
    'I. Kishan',
    'S. Yadav',
    'T. Varma',
    'H. Pandya',
    'T. David',
    'N. Wadhera',
    'P. Chawla',
    'J. Bumrah',
    'G. Coetzee',
    'A. Madhwal',
  ],
  csk: [
    'R. Gaikwad',
    'R. Ravindra',
    'A. Rahane',
    'S. Dube',
    'D. Mitchell',
    'R. Jadeja',
    'MS Dhoni',
    'S. Thakur',
    'D. Chahar',
    'M. Pathirana',
    'T. Deshpande',
  ],
};

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function createDatabase(
  dbPath: string,
  options: { seedDemo?: boolean } = {}
): DatabaseSync {
  const seedDemo = options.seedDemo ?? dbPath === ':memory:';
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      venue TEXT NOT NULL DEFAULT 'Stadium Ground',
      format TEXT NOT NULL DEFAULT 'T20',
      source TEXT NOT NULL DEFAULT 'official',
      status TEXT NOT NULL CHECK (status IN ('upcoming', 'active', 'completed')) DEFAULT 'active',
      innings INTEGER NOT NULL DEFAULT 1,
      max_overs INTEGER NOT NULL DEFAULT 20,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      target INTEGER,
      event_name TEXT,
      match_date TEXT,
      outcome_text TEXT,
      external_url TEXT,
      team_a_squad_json TEXT NOT NULL DEFAULT '[]',
      team_b_squad_json TEXT NOT NULL DEFAULT '[]',
      striker TEXT,
      non_striker TEXT,
      bowler TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS balls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      legal_ball INTEGER NOT NULL DEFAULT 1,
      runs INTEGER NOT NULL DEFAULT 0,
      extras INTEGER NOT NULL DEFAULT 0,
      extras_type TEXT,
      wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT,
      fielder TEXT,
      dismissed_batter TEXT,
      shot_zone TEXT,
      batter TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      commentary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(match_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_innings ON balls(match_id, cycle_number, innings, over_num);

    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
      points INTEGER,
      scored INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, match_id, cycle_number, innings, over_num)
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_match_scored ON predictions(match_id, scored);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match ON chat_messages(match_id, id);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL,
      highlights_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(match_id, cycle_number, innings)
    );

    CREATE TABLE IF NOT EXISTS live_world_scores (
      match_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      score_a TEXT,
      score_b TEXT,
      batting_team TEXT,
      is_live INTEGER NOT NULL DEFAULT 0,
      link TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cricapi_cache (
      cache_key TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS player_profiles (
      name_key TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      country TEXT,
      batting_style TEXT,
      bowling_style TEXT,
      career_stats_json TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      balance INTEGER NOT NULL DEFAULT 10000,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exchange_bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      market_type TEXT NOT NULL,
      side TEXT NOT NULL,
      selection_label TEXT NOT NULL,
      selection_json TEXT NOT NULL,
      odds REAL NOT NULL,
      stake INTEGER NOT NULL,
      liability INTEGER NOT NULL,
      potential_payout INTEGER NOT NULL,
      entry_seq INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('open', 'won', 'lost', 'cashed_out', 'void')) DEFAULT 'open',
      payout INTEGER NOT NULL DEFAULT 0,
      settled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_exchange_bets_match_open ON exchange_bets(match_id, status);
    CREATE INDEX IF NOT EXISTS idx_exchange_bets_user ON exchange_bets(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS fantasy_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      players_json TEXT NOT NULL,
      captain TEXT NOT NULL,
      vice_captain TEXT NOT NULL,
      total_credits REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, match_id, cycle_number)
    );
  `);

  ensureColumn(db, 'matches', 'event_name', 'TEXT');
  ensureColumn(db, 'matches', 'match_date', 'TEXT');
  ensureColumn(db, 'matches', 'outcome_text', 'TEXT');
  ensureColumn(db, 'matches', 'external_url', 'TEXT');
  ensureColumn(db, 'matches', 'live_score_a', 'TEXT');
  ensureColumn(db, 'matches', 'live_score_b', 'TEXT');
  ensureColumn(db, 'matches', 'live_batting_team', 'TEXT');
  ensureColumn(db, 'matches', 'external_scorecard_json', 'TEXT');
  ensureColumn(db, 'matches', 'external_scorecard_at', 'INTEGER');

  seedDefaults(db, seedDemo);
  return db;
}

function seedDefaults(db: DatabaseSync, seedDemo: boolean): void {
  if (!seedDemo) return;
  const existingAdmin = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('admin@krikbuzz.live') as { id: number } | undefined;

  if (!existingAdmin) {
    const adminHash = bcrypt.hashSync('admin123', 10);
    db.prepare(
      'INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run('admin@krikbuzz.live', 'Match Control Admin', adminHash, 'admin');
  }

  const existingFan = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('fan@krikbuzz.live') as { id: number } | undefined;

  if (!existingFan) {
    const fanHash = bcrypt.hashSync('fan123', 10);
    db.prepare(
      'INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run('fan@krikbuzz.live', 'Aarav (SuperFan)', fanHash, 'fan');
  }

  // Required contract demo match (clearly marked simulated)
  const existingDemo = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo');
  if (!existingDemo) {
    db.prepare(
      `INSERT INTO matches (
        id, title, team_a, team_b, venue, format, source, status, innings, max_overs,
        cycle_number, event_name, team_a_squad_json, team_b_squad_json, striker, non_striker, bowler
      ) VALUES (?, ?, ?, ?, ?, 'BLITZ', 'simulated', 'active', 1, 5, 1, 'Contract Live Simulator', ?, ?, ?, ?, ?)`
    ).run(
      'demo',
      'Demo Simulator Match (5-Over Loop)',
      'Mumbai Strikers',
      'Chennai Titans',
      'Demo Sandbox',
      JSON.stringify(DEFAULT_SQUADS.mi),
      JSON.stringify(DEFAULT_SQUADS.csk),
      DEFAULT_SQUADS.mi[0],
      DEFAULT_SQUADS.mi[1],
      DEFAULT_SQUADS.csk[8]
    );
  }
}
