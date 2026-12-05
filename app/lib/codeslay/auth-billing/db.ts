import type BetterSqlite3 from 'better-sqlite3';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as agencySchema from '../agency/agency-schema.ts';
import * as deploySchema from '../deploy/deploy-schema.ts';
import * as schema from './schema.ts';

const combinedSchema = { ...schema, ...deploySchema, ...agencySchema };
export type CodeslayDb = BetterSQLite3Database<typeof combinedSchema>;

export interface DatabaseHandle {
  db: CodeslayDb;
  sqlite: BetterSqlite3.Database;
  dbPath: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'none',
  credits_balance INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  files_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user_updated ON projects(user_id, updated_at);

CREATE TABLE IF NOT EXISTS project_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  files_json TEXT NOT NULL,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snapshots_project ON project_snapshots(project_id, created_at);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON credit_ledger(user_id, created_at);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  custom_domain TEXT UNIQUE,
  domain_verified INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deployments_project ON deployments(project_id);
CREATE INDEX IF NOT EXISTS idx_deployments_user ON deployments(user_id);
CREATE INDEX IF NOT EXISTS idx_deployments_slug ON deployments(slug);
CREATE INDEX IF NOT EXISTS idx_deployments_domain ON deployments(custom_domain);

CREATE TABLE IF NOT EXISTS agencies (
  id TEXT PRIMARY KEY NOT NULL,
  owner_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  agency_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  support_email TEXT,
  custom_portal_domain TEXT UNIQUE,
  brand_color TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agencies_slug ON agencies(slug);
CREATE INDEX IF NOT EXISTS idx_agencies_domain ON agencies(custom_portal_domain);

CREATE TABLE IF NOT EXISTS client_invites (
  id TEXT PRIMARY KEY NOT NULL,
  agency_id TEXT NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  client_email TEXT,
  invite_token TEXT NOT NULL UNIQUE,
  permission TEXT NOT NULL DEFAULT 'comment',
  expires_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invites_agency ON client_invites(agency_id, created_at);
CREATE INDEX IF NOT EXISTS idx_invites_token ON client_invites(invite_token);

CREATE TABLE IF NOT EXISTS client_feedback (
  id TEXT PRIMARY KEY NOT NULL,
  invite_id TEXT NOT NULL REFERENCES client_invites(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  target_oid TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_project ON client_feedback(project_id, created_at);
`;

const handles = new Map<string, DatabaseHandle>();

function isNodeRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.versions?.node) &&
    !('WebSocketPair' in globalThis)
  );
}

/** Run idempotent schema migrations against the underlying SQLite connection. */
export function ensureSchema(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(SCHEMA_SQL);
  const cols = sqlite.prepare("PRAGMA table_info('agencies')").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'brand_color')) {
    sqlite.exec('ALTER TABLE agencies ADD COLUMN brand_color TEXT');
  }
}

/** Open (or reuse) the auto-migrated SQLite Drizzle handle at `./data/codeslay.db`. */
export async function getDatabase(customPath?: string): Promise<DatabaseHandle> {
  if (!isNodeRuntime()) {
    throw new Error('Local SQLite database requires Node.js runtime.');
  }

  const fsMod = await import(/* @vite-ignore */ 'node:fs');
  const pathMod = await import(/* @vite-ignore */ 'node:path');
  const modMod = await import(/* @vite-ignore */ 'node:module');

  const rawPath = customPath || process.env.CODESLAY_DB_PATH || './data/codeslay.db';
  const resolvedPath = rawPath === ':memory:' ? ':memory:' : pathMod.resolve(process.cwd(), rawPath);

  const existing = handles.get(resolvedPath);

  if (existing) {
    return existing;
  }

  if (resolvedPath !== ':memory:') {
    fsMod.mkdirSync(pathMod.dirname(resolvedPath), { recursive: true });
  }

  const require = modMod.createRequire(import.meta.url);
  const Database = require('better-sqlite3') as typeof BetterSqlite3;
  const drizzleModName = 'drizzle-orm/better-sqlite3';
  const { drizzle } = await import(/* @vite-ignore */ drizzleModName);

  const sqlite = new Database(resolvedPath);
  ensureSchema(sqlite);

  const db = drizzle(sqlite, { schema: combinedSchema }) as CodeslayDb;
  const handle: DatabaseHandle = { db, sqlite, dbPath: resolvedPath };
  handles.set(resolvedPath, handle);

  return handle;
}

/** Close cached SQLite connections (used in unit tests). */
export function closeAllDatabases(): void {
  for (const handle of handles.values()) {
    try {
      handle.sqlite.close();
    } catch {
      // Ignore already closed connections
    }
  }

  handles.clear();
}
