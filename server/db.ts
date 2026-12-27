import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type SqlParam = SQLInputValue;

export interface RunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    email TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE user_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme_mode TEXT NOT NULL DEFAULT 'dark' CHECK (theme_mode IN ('dark', 'light', 'system')),
    accent TEXT NOT NULL DEFAULT 'blue' CHECK (accent IN ('blue', 'indigo', 'violet', 'teal', 'rose', 'amber')),
    default_visibility TEXT NOT NULL DEFAULT 'private' CHECK (default_visibility IN ('private', 'members', 'users')),
    default_share_ids TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    csrf_token TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);
  CREATE INDEX idx_sessions_expires ON sessions(expires_at);

  CREATE TABLE invites (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    used_at TEXT
  );
  CREATE INDEX idx_invites_token ON invites(token_hash);

  CREATE TABLE dreams (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    dream_date TEXT NOT NULL,
    dream_time TEXT,
    mood INTEGER NOT NULL CHECK (mood BETWEEN 1 AND 5),
    sleep_quality INTEGER NOT NULL CHECK (sleep_quality BETWEEN 1 AND 5),
    clarity INTEGER NOT NULL CHECK (clarity BETWEEN 1 AND 5),
    realism INTEGER NOT NULL CHECK (realism BETWEEN 1 AND 5),
    awareness INTEGER NOT NULL CHECK (awareness BETWEEN 1 AND 5),
    recall INTEGER NOT NULL CHECK (recall BETWEEN 1 AND 5),
    sleep_hours REAL CHECK (sleep_hours IS NULL OR (sleep_hours >= 0 AND sleep_hours <= 24)),
    lucidity INTEGER CHECK (lucidity IS NULL OR lucidity BETWEEN 1 AND 5),
    control INTEGER CHECK (control IS NULL OR control BETWEEN 1 AND 5),
    reality_check TEXT,
    favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'members', 'users')),
    allow_comments INTEGER NOT NULL DEFAULT 1 CHECK (allow_comments IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_dreams_user_date ON dreams(user_id, dream_date DESC);
  CREATE INDEX idx_dreams_date ON dreams(dream_date DESC);

  CREATE TABLE dream_types (
    dream_id TEXT NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    PRIMARY KEY (dream_id, type)
  );

  CREATE TABLE tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (user_id, normalized_name)
  );

  CREATE TABLE dream_tags (
    dream_id TEXT NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (dream_id, tag_id)
  );
  CREATE INDEX idx_dream_tags_tag ON dream_tags(tag_id);

  CREATE TABLE dream_shares (
    dream_id TEXT NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (dream_id, user_id)
  );
  CREATE INDEX idx_dream_shares_user ON dream_shares(user_id);

  CREATE TABLE comments (
    id TEXT PRIMARY KEY,
    dream_id TEXT NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_comments_dream ON comments(dream_id, created_at);

  CREATE TABLE reactions (
    dream_id TEXT NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction TEXT NOT NULL CHECK (reaction IN ('heart', 'moon', 'star', 'hug', 'eyes')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (dream_id, user_id)
  );

  CREATE TABLE login_failures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    ip TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_login_failures_username ON login_failures(username, created_at);
  CREATE INDEX idx_login_failures_ip ON login_failures(ip, created_at);
  `,
  `
  -- 1.2.0 removes the redundant "dream awareness" rating. Lucidity already
  -- captures how aware you were, and it only applies to lucid dreams.
  ALTER TABLE dreams DROP COLUMN awareness;
  `,
];

export class DrealDb {
  readonly raw: DatabaseSync;
  private txDepth = 0;

  constructor(filename: string) {
    if (filename !== ':memory:') {
      mkdirSync(dirname(filename), { recursive: true });
    }
    this.raw = new DatabaseSync(filename);
    this.raw.exec('PRAGMA foreign_keys = ON;');
    this.raw.exec('PRAGMA busy_timeout = 5000;');
    if (filename !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL;');
      this.raw.exec('PRAGMA synchronous = NORMAL;');
    }
    this.migrate();
  }

  get<T>(sql: string, ...params: SqlParam[]): T | undefined {
    const stmt = this.raw.prepare(sql);
    return stmt.get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: SqlParam[]): T[] {
    const stmt = this.raw.prepare(sql);
    return stmt.all(...params) as T[];
  }

  run(sql: string, ...params: SqlParam[]): RunResult {
    const stmt = this.raw.prepare(sql);
    const result = stmt.run(...params);
    return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  /**
   * Runs a synchronous transaction. Nested calls reuse the outer transaction.
   * Any thrown error rolls the whole transaction back.
   */
  transaction<T>(fn: () => T): T {
    if (this.txDepth > 0) {
      this.txDepth += 1;
      try {
        return fn();
      } finally {
        this.txDepth -= 1;
      }
    }

    this.raw.exec('BEGIN IMMEDIATE;');
    this.txDepth = 1;
    try {
      const result = fn();
      this.raw.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        this.raw.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failures; the original error is more useful.
      }
      throw error;
    } finally {
      this.txDepth = 0;
    }
  }

  close(): void {
    try {
      this.raw.close();
    } catch {
      // Already closed.
    }
  }

  private migrate(): void {
    const row = this.get<{ user_version: number }>('PRAGMA user_version');
    const current = Number(row?.user_version ?? 0);
    for (let version = current; version < MIGRATIONS.length; version += 1) {
      const sql = MIGRATIONS[version];
      if (!sql) continue;
      this.transaction(() => {
        this.raw.exec(sql);
        this.raw.exec(`PRAGMA user_version = ${version + 1};`);
      });
    }
  }
}

export function openDatabase(filename: string): DrealDb {
  return new DrealDb(filename);
}
