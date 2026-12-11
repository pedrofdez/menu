// A backup is only a backup if it opens, holds the same rows, and the old ones
// are cleared out (PLAN.md section 10).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBackup } from '../scripts/backup.ts';
import { openDb } from '../server/db.ts';
import { putWeek } from '../server/week.ts';
import { putPantry } from '../server/pantry.ts';
import { freshWeek, pantryWith } from './helpers.ts';

function liveDatabase(dir: string): string {
  const path = join(dir, 'plan.db');
  const db = openDb(path);
  putWeek(db, '2026-W50', 'nov26', freshWeek(), 0);
  putWeek(db, '2026-W51', 'nov26', freshWeek(), 0);
  putPantry(db, pantryWith('pollo', 'boniato'), 0);
  db.prepare('INSERT INTO session (id, created_at, expires_at) VALUES (?, ?, ?)')
    .run('s1', '2026-12-11T10:00:00.000Z', '2027-12-11T10:00:00.000Z');
  db.close();
  return path;
}

test('the copy holds everything the live database held', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-backup-'));
  try {
    const dbPath = liveDatabase(dir);
    const result = await runBackup({ dbPath, dir: join(dir, 'backups'), now: new Date('2026-12-11T04:20:00Z') });

    assert.match(result.file, /plan-2026-12-11\.db$/);
    assert.ok(result.bytes > 0);
    assert.equal(result.pushed, false, 'no remote configured, so nothing was pushed');

    const copy = new DatabaseSync(result.file, { readOnly: true });
    const weeks = copy.prepare('SELECT week, rev FROM week ORDER BY week').all() as { week: string }[];
    assert.deepEqual(weeks.map((row) => row.week), ['2026-W50', '2026-W51']);
    assert.equal((copy.prepare('SELECT COUNT(*) AS n FROM pantry').get() as { n: number }).n, 1);
    assert.equal((copy.prepare('SELECT COUNT(*) AS n FROM session').get() as { n: number }).n, 1);
    copy.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a backup taken while the server is writing is still consistent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-backup-'));
  try {
    const dbPath = liveDatabase(dir);
    // Keep a connection open and write through it, as the running service would.
    const live = openDb(dbPath);
    putWeek(live, '2026-W52', 'nov26', freshWeek(), 0);
    const result = await runBackup({ dbPath, dir: join(dir, 'backups'), now: new Date('2026-12-12T04:20:00Z') });
    putWeek(live, '2026-W02', 'nov26', freshWeek(), 0); // after the snapshot
    live.close();

    const copy = new DatabaseSync(result.file, { readOnly: true });
    const weeks = (copy.prepare('SELECT week FROM week').all() as { week: string }[]).map((r) => r.week);
    assert.ok(weeks.includes('2026-W52'), 'what was committed before the backup is in it');
    copy.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('copies older than the window are cleared out, newer ones kept', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-backup-'));
  try {
    const dbPath = liveDatabase(dir);
    const backups = join(dir, 'backups');
    mkdirSync(backups, { recursive: true });
    const now = new Date('2026-12-11T04:20:00Z');
    for (const old of ['plan-2026-10-01.db', 'plan-2026-11-01.db', 'plan-2026-12-05.db']) {
      writeFileSync(join(backups, old), 'x', { flag: 'w' });
    }
    const result = await runBackup({ dbPath, dir: backups, keepDays: 30, now });
    assert.deepEqual(result.pruned.sort(), ['plan-2026-10-01.db', 'plan-2026-11-01.db']);
    const left = readdirSync(backups).sort();
    assert.deepEqual(left, ['plan-2026-12-05.db', 'plan-2026-12-11.db'],
      'one file per backup: no -wal or -shm left beside it');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('restoring is copying one file back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-backup-'));
  try {
    const dbPath = liveDatabase(dir);
    const result = await runBackup({ dbPath, dir: join(dir, 'backups'), now: new Date('2026-12-11T04:20:00Z') });

    // Lose the database, put the backup in its place, carry on.
    rmSync(dbPath);
    rmSync(`${dbPath}-wal`, { force: true });
    rmSync(`${dbPath}-shm`, { force: true });
    const { copyFileSync } = await import('node:fs');
    copyFileSync(result.file, dbPath);

    const restored = openDb(dbPath);
    const weeks = (restored.prepare('SELECT week FROM week ORDER BY week').all() as { week: string }[])
      .map((row) => row.week);
    assert.deepEqual(weeks, ['2026-W50', '2026-W51']);
    // And the service can still write to it.
    assert.equal(putWeek(restored, '2026-W50', 'nov26', freshWeek(), 1).ok, true);
    restored.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
