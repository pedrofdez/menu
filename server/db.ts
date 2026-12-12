// One SQLite file, plain SQL, no ORM (PLAN.md section 2).

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  // WAL survives a crash mid-write and lets the nightly backup read along.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
  // CREATE TABLE IF NOT EXISTS leaves an older file alone, so new columns are
  // added by hand. There is one database and one of each column, so a check
  // against table_info is the whole migration.
  const columns = db.prepare('PRAGMA table_info(credential)').all() as { name: string }[];
  if (!columns.some((column) => column.name === 'setup_token_hash')) {
    db.exec("ALTER TABLE credential ADD COLUMN setup_token_hash TEXT NOT NULL DEFAULT ''");
  }
  return db;
}

export function now(): string {
  return new Date().toISOString();
}
