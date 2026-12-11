// The week document: read it, and write it only if the phone was working from
// the revision the server still has (PLAN.md section 7).

import type { Db } from './db.ts';
import { now } from './db.ts';

export interface StoredDoc {
  doc: unknown;
  rev: number;
}

export type WriteResult =
  | { ok: true; rev: number }
  | { ok: false; conflict: StoredDoc };

export const WEEK_PATTERN = /^\d{4}-W\d{2}$/;

export function getWeek(db: Db, week: string): StoredDoc | null {
  const row = db.prepare('SELECT doc, rev FROM week WHERE week = ?').get(week) as
    | { doc: string; rev: number }
    | undefined;
  return row ? { doc: JSON.parse(row.doc), rev: row.rev } : null;
}

export function putWeek(
  db: Db,
  week: string,
  planId: string,
  doc: unknown,
  baseRev: number,
): WriteResult {
  const current = getWeek(db, week);
  const rev = current?.rev ?? 0;
  if (rev !== baseRev) return { ok: false, conflict: current ?? { doc: null, rev: 0 } };
  const next = rev + 1;
  db.prepare(
    `INSERT INTO week (week, plan_id, doc, rev, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(week) DO UPDATE SET doc = excluded.doc, rev = excluded.rev,
                                     updated_at = excluded.updated_at`,
  ).run(week, planId, JSON.stringify(doc), next, now());
  return { ok: true, rev: next };
}
