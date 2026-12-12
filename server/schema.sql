-- The state the phone keeps, and what is needed to let exactly one person in.
-- Plain SQL against node:sqlite (PLAN.md section 5.3).

CREATE TABLE IF NOT EXISTS week (
  week       TEXT PRIMARY KEY,   -- ISO week, '2026-W50'
  plan_id    TEXT NOT NULL,      -- 'nov26'
  doc        TEXT NOT NULL,      -- WeekDoc as JSON
  rev        INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pantry (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  doc        TEXT NOT NULL,
  rev        INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credential (
  id         TEXT PRIMARY KEY,   -- base64url credential id
  public_key BLOB NOT NULL,
  counter    INTEGER NOT NULL,
  transports TEXT,
  created_at TEXT NOT NULL,
  -- The setup token this passkey was registered with, hashed. Rotating
  -- SETUP_TOKEN is what reopens registration after a lost phone; an empty
  -- hash means "unknown", which keeps registration closed.
  setup_token_hash TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS session (
  id         TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- The challenge between /options and /verify. One person, so one row per kind.
CREATE TABLE IF NOT EXISTS challenge (
  kind       TEXT PRIMARY KEY CHECK (kind IN ('register', 'login')),
  challenge  TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
