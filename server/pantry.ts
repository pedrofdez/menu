// The pantry: one row, same revision rule as the week.

import type { Db } from './db.ts';
import { now } from './db.ts';
import type { StoredDoc, WriteResult } from './week.ts';

export function getPantry(db: Db): StoredDoc | null {
  const row = db.prepare('SELECT doc, rev FROM pantry WHERE id = 1').get() as
    | { doc: string; rev: number }
    | undefined;
  return row ? { doc: JSON.parse(row.doc), rev: row.rev } : null;
}

export function putPantry(db: Db, doc: unknown, baseRev: number): WriteResult {
  const current = getPantry(db);
  const rev = current?.rev ?? 0;
  if (rev !== baseRev) return { ok: false, conflict: current ?? { doc: null, rev: 0 } };
  const next = rev + 1;
  db.prepare(
    `INSERT INTO pantry (id, doc, rev, updated_at) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET doc = excluded.doc, rev = excluded.rev,
                                   updated_at = excluded.updated_at`,
  ).run(JSON.stringify(doc), next, now());
  return { ok: true, rev: next };
}
