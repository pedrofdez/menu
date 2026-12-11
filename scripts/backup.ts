// Nightly backup: a consistent copy of the SQLite file, then rsync to the
// Hetzner Storage Box, keeping 30 days (PLAN.md section 10). Run by a systemd
// timer:  node scripts/backup.ts
//
// Restoring is copying one file back to DB_PATH and restarting the service.

import { backup, DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface BackupOptions {
  dbPath: string;
  dir: string;
  /** rsync target, e.g. u1234@u1234.your-storagebox.de:plan/. Skipped when empty. */
  remote?: string;
  keepDays?: number;
  now?: Date;
}

export interface BackupResult {
  file: string;
  bytes: number;
  pruned: string[];
  pushed: boolean;
}

const stamp = (date: Date): string => date.toISOString().slice(0, 10);

/** Writes a copy that is safe to take while the server is running. */
export async function runBackup(options: BackupOptions): Promise<BackupResult> {
  const now = options.now ?? new Date();
  const keepDays = options.keepDays ?? 30;
  mkdirSync(options.dir, { recursive: true });
  const file = join(options.dir, `plan-${stamp(now)}.db`);

  const source = new DatabaseSync(options.dbPath, { readOnly: true });
  try {
    await backup(source, file);
  } finally {
    source.close();
  }

  // A backup nobody can open is not a backup. The copy inherits WAL mode, which
  // would leave -wal and -shm files beside it; DELETE mode collapses it into the
  // single file a restore copies back.
  const copy = new DatabaseSync(file);
  try {
    const check = copy.prepare('PRAGMA integrity_check').get() as { integrity_check?: string };
    if (check['integrity_check'] !== 'ok') throw new Error(`integrity_check said ${check['integrity_check']}`);
    copy.prepare('SELECT COUNT(*) AS n FROM week').get();
    copy.exec('PRAGMA journal_mode = DELETE');
  } finally {
    copy.close();
  }

  const cutoff = now.getTime() - keepDays * 86_400_000;
  const pruned: string[] = [];
  for (const name of readdirSync(options.dir)) {
    if (!/^plan-\d{4}-\d{2}-\d{2}\.db$/.test(name) || name === `plan-${stamp(now)}.db`) continue;
    const day = Date.parse(`${name.slice(5, 15)}T00:00:00Z`);
    if (Number.isFinite(day) && day < cutoff) {
      rmSync(join(options.dir, name));
      pruned.push(name);
    }
  }

  let pushed = false;
  if (options.remote) {
    execFileSync('rsync', ['--archive', '--delete', '--quiet', `${options.dir}/`, options.remote], {
      stdio: 'inherit',
    });
    pushed = true;
  }

  return { file, bytes: statSync(file).size, pruned, pushed };
}

if (import.meta.main) {
  const dbPath = process.env['DB_PATH'] ?? '/var/lib/plan/plan.db';
  const dir = process.env['BACKUP_DIR'] ?? '/var/lib/plan/backups';
  const remote = process.env['BACKUP_REMOTE'] ?? '';
  const result = await runBackup({
    dbPath,
    dir,
    ...(remote === '' ? {} : { remote }),
    keepDays: Number(process.env['BACKUP_KEEP'] ?? 30),
  });
  console.log(
    `backup ${result.file} (${(result.bytes / 1024).toFixed(1)} kB)` +
      `${result.pruned.length > 0 ? `, pruned ${result.pruned.length}` : ''}` +
      `${result.pushed ? ', pushed to the Storage Box' : ''}`,
  );
}
