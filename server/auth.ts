// One person, one passkey. Registration is open only while no credential
// exists and the request carries SETUP_TOKEN; after that it is Face ID
// (PLAN.md section 7).

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { Db } from './db.ts';
import { now } from './db.ts';

export const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 365;
const CHALLENGE_MINUTES = 5;
const USER_ID = new TextEncoder().encode('pedro');
const USER_NAME = 'pedro';

export interface AuthConfig {
  rpId: string;
  origin: string;
  setupToken: string;
  /** Off outside production, so tests can use plain http. */
  secureCookies?: boolean;
}

interface CredentialRow {
  id: string;
  public_key: Uint8Array;
  counter: number;
  transports: string | null;
  setup_token_hash: string;
}

const ms = (minutes: number): number => minutes * 60_000;

export function storedCredential(db: Db): CredentialRow | undefined {
  return db
    .prepare('SELECT id, public_key, counter, transports, setup_token_hash FROM credential LIMIT 1')
    .get() as
    | CredentialRow
    | undefined;
}

export function hasCredential(db: Db): boolean {
  return storedCredential(db) !== undefined;
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Registration is open while no passkey exists, and again once SETUP_TOKEN has
 * been rotated: a lost phone is re-registered by putting a new token in
 * /etc/plan/env (PLAN.md sections 7 and 13). The one-time link cannot be
 * replayed, because the passkey remembers the token that made it. A passkey
 * with no remembered token stays closed; the database is the only way back.
 */
export function registrationOpen(db: Db, config: AuthConfig): boolean {
  const credential = storedCredential(db);
  if (!credential) return true;
  if (credential.setup_token_hash === '') return false;
  return credential.setup_token_hash !== tokenHash(config.setupToken);
}

/** Constant time, so the token cannot be guessed a character at a time. */
export function tokenMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || expected === '') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function saveChallenge(db: Db, kind: 'register' | 'login', challenge: string): void {
  db.prepare(
    `INSERT INTO challenge (kind, challenge, expires_at) VALUES (?, ?, ?)
     ON CONFLICT(kind) DO UPDATE SET challenge = excluded.challenge, expires_at = excluded.expires_at`,
  ).run(kind, challenge, new Date(Date.now() + ms(CHALLENGE_MINUTES)).toISOString());
}

function takeChallenge(db: Db, kind: 'register' | 'login'): string | null {
  const row = db.prepare('SELECT challenge, expires_at FROM challenge WHERE kind = ?').get(kind) as
    | { challenge: string; expires_at: string }
    | undefined;
  db.prepare('DELETE FROM challenge WHERE kind = ?').run(kind);
  if (!row || row.expires_at < now()) return null;
  return row.challenge;
}

export function createSession(db: Db): string {
  const id = randomUUID();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  db.prepare('INSERT INTO session (id, created_at, expires_at) VALUES (?, ?, ?)').run(id, now(), expires);
  return id;
}

/** A valid session renews itself, so the year starts again on every use. */
export function readSession(db: Db, id: string | undefined): string | null {
  if (!id) return null;
  const row = db.prepare('SELECT id, expires_at FROM session WHERE id = ?').get(id) as
    | { id: string; expires_at: string }
    | undefined;
  if (!row) return null;
  if (row.expires_at < now()) {
    db.prepare('DELETE FROM session WHERE id = ?').run(id);
    return null;
  }
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  db.prepare('UPDATE session SET expires_at = ? WHERE id = ?').run(expires, id);
  return row.id;
}

export function endSession(db: Db, id: string | undefined): void {
  if (id) db.prepare('DELETE FROM session WHERE id = ?').run(id);
}

export function sessionCookie(id: string, config: AuthConfig): string {
  const parts = [
    `${SESSION_COOKIE}=${id}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 86_400}`,
  ];
  if (config.secureCookies !== false) parts.push('Secure');
  return parts.join('; ');
}

export function clearCookie(config: AuthConfig): string {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.secureCookies !== false) parts.push('Secure');
  return parts.join('; ');
}

export async function registrationOptions(db: Db, config: AuthConfig): Promise<unknown> {
  const options = await generateRegistrationOptions({
    rpName: 'Plan nutricional',
    rpID: config.rpId,
    userID: USER_ID,
    userName: USER_NAME,
    attestationType: 'none',
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'required',
    },
  });
  saveChallenge(db, 'register', options.challenge);
  return options;
}

export async function verifyRegistration(db: Db, config: AuthConfig, response: unknown): Promise<boolean> {
  const expected = takeChallenge(db, 'register');
  if (!expected) return false;
  // A malformed payload makes the library throw; that is a bad request, not a
  // broken server, so it comes back as "could not verify".
  try {
    return await runRegistration(db, config, response, expected);
  } catch {
    return false;
  }
}

async function runRegistration(
  db: Db,
  config: AuthConfig,
  response: unknown,
  expected: string,
): Promise<boolean> {
  const result = await verifyRegistrationResponse({
    response: response as Parameters<typeof verifyRegistrationResponse>[0]['response'],
    expectedChallenge: expected,
    expectedOrigin: config.origin,
    expectedRPID: config.rpId,
    requireUserVerification: true,
  });
  if (!result.verified || !result.registrationInfo) return false;
  const credential = result.registrationInfo.credential;
  // One person, one passkey: a new one replaces the old, and the old phone's
  // session goes with it.
  db.prepare('DELETE FROM credential').run();
  db.prepare('DELETE FROM session').run();
  db.prepare(
    `INSERT INTO credential (id, public_key, counter, transports, created_at, setup_token_hash)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    credential.id,
    credential.publicKey,
    credential.counter,
    JSON.stringify(credential.transports ?? []),
    now(),
    tokenHash(config.setupToken),
  );
  return true;
}

export async function authenticationOptions(db: Db, config: AuthConfig): Promise<unknown> {
  const credential = storedCredential(db);
  const options = await generateAuthenticationOptions({
    rpID: config.rpId,
    userVerification: 'required',
    allowCredentials: credential ? [{ id: credential.id }] : [],
  });
  saveChallenge(db, 'login', options.challenge);
  return options;
}

export async function verifyAuthentication(db: Db, config: AuthConfig, response: unknown): Promise<boolean> {
  const expected = takeChallenge(db, 'login');
  const credential = storedCredential(db);
  if (!expected || !credential) return false;
  try {
    return await runAuthentication(db, config, response, expected, credential);
  } catch {
    return false;
  }
}

async function runAuthentication(
  db: Db,
  config: AuthConfig,
  response: unknown,
  expected: string,
  credential: CredentialRow,
): Promise<boolean> {
  const result = await verifyAuthenticationResponse({
    response: response as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
    expectedChallenge: expected,
    expectedOrigin: config.origin,
    expectedRPID: config.rpId,
    requireUserVerification: true,
    credential: {
      id: credential.id,
      publicKey: new Uint8Array(credential.public_key),
      counter: credential.counter,
    },
  });
  if (!result.verified) return false;
  db.prepare('UPDATE credential SET counter = ? WHERE id = ?').run(
    result.authenticationInfo.newCounter,
    credential.id,
  );
  return true;
}
