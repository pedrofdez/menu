// One Node process behind Caddy: it checks the passkey, stores the week and the
// pantry, and computes nothing (PLAN.md sections 4 and 7). Run directly by Node,
// no build step:  node server/main.ts

import { createServer, type Server } from 'node:http';
import {
  SESSION_COOKIE,
  type AuthConfig,
  authenticationOptions,
  clearCookie,
  createSession,
  endSession,
  hasCredential,
  readSession,
  registrationOpen,
  registrationOptions,
  sessionCookie,
  tokenMatches,
  verifyAuthentication,
  verifyRegistration,
} from './auth.ts';
import { openDb, type Db } from './db.ts';
import { getPantry, putPantry } from './pantry.ts';
import { WEEK_PATTERN, getWeek, putWeek } from './week.ts';
import { createRouter, error, json, type Ctx, type Handler, type Reply } from './router.ts';

export interface Config extends AuthConfig {
  dbPath: string;
  planId?: string;
}

interface Body {
  doc?: unknown;
  baseRev?: unknown;
  token?: unknown;
  response?: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createApp(config: Config): { server: Server; db: Db } {
  const db = openDb(config.dbPath);
  const planId = config.planId ?? 'nov26';
  const router = createRouter();

  /** Every /api route but auth and /healthz needs a session. */
  const guarded = (handler: Handler): Handler => (ctx: Ctx) => {
    if (!readSession(db, ctx.cookies[SESSION_COOKIE])) return error(401, 'sign in first');
    return handler(ctx);
  };

  const readWrite = async (ctx: Ctx): Promise<{ doc: unknown; baseRev: number } | Reply> => {
    const body = (await ctx.json()) as Body | undefined;
    if (!isObject(body) || !isObject(body.doc)) return error(400, 'doc is required');
    const baseRev = body.baseRev;
    if (typeof baseRev !== 'number' || !Number.isInteger(baseRev) || baseRev < 0) {
      return error(400, 'baseRev is required');
    }
    return { doc: body.doc, baseRev };
  };

  router.add('GET', '/healthz', () => ({ status: 200, text: 'ok' }));

  // Which screen the app should show first: setup, login, or straight in.
  router.add('GET', '/api/auth/state', (ctx) =>
    json({
      registered: hasCredential(db),
      signedIn: readSession(db, ctx.cookies[SESSION_COOKIE]) !== null,
    }),
  );

  router.add('POST', '/api/auth/register/options', async (ctx) => {
    const body = (await ctx.json()) as Body | undefined;
    if (!tokenMatches(body?.token, config.setupToken)) return error(403, 'bad setup token');
    if (!registrationOpen(db, config)) return error(403, 'already registered');
    return json(await registrationOptions(db, config));
  });

  router.add('POST', '/api/auth/register/verify', async (ctx) => {
    const body = (await ctx.json()) as Body | undefined;
    if (!tokenMatches(body?.token, config.setupToken)) return error(403, 'bad setup token');
    if (!registrationOpen(db, config)) return error(403, 'already registered');
    if (!(await verifyRegistration(db, config, body?.response))) return error(400, 'could not verify');
    return {
      status: 200,
      body: { ok: true },
      headers: { 'set-cookie': sessionCookie(createSession(db), config) },
    };
  });

  router.add('POST', '/api/auth/login/options', async () => {
    if (!hasCredential(db)) return error(409, 'no passkey yet');
    return json(await authenticationOptions(db, config));
  });

  router.add('POST', '/api/auth/login/verify', async (ctx) => {
    const body = (await ctx.json()) as Body | undefined;
    if (!(await verifyAuthentication(db, config, body?.response))) return error(401, 'could not verify');
    return {
      status: 200,
      body: { ok: true },
      headers: { 'set-cookie': sessionCookie(createSession(db), config) },
    };
  });

  router.add('POST', '/api/auth/logout', (ctx) => {
    endSession(db, ctx.cookies[SESSION_COOKIE]);
    return { status: 200, body: { ok: true }, headers: { 'set-cookie': clearCookie(config) } };
  });

  router.add(
    'GET',
    '/api/week/:week',
    guarded((ctx) => {
      const week = ctx.params['week'] ?? '';
      if (!WEEK_PATTERN.test(week)) return error(400, 'bad week');
      const stored = getWeek(db, week);
      // No copy yet: the phone starts the week from the plan itself.
      return stored ? json(stored) : error(404, 'no week yet');
    }),
  );

  router.add(
    'PUT',
    '/api/week/:week',
    guarded(async (ctx) => {
      const week = ctx.params['week'] ?? '';
      if (!WEEK_PATTERN.test(week)) return error(400, 'bad week');
      const parsed = await readWrite(ctx);
      if ('status' in parsed) return parsed;
      const result = putWeek(db, week, planId, parsed.doc, parsed.baseRev);
      return result.ok ? json({ rev: result.rev }) : json(result.conflict, 409);
    }),
  );

  router.add(
    'GET',
    '/api/pantry',
    guarded(() => {
      const stored = getPantry(db);
      return stored ? json(stored) : error(404, 'no pantry yet');
    }),
  );

  router.add(
    'PUT',
    '/api/pantry',
    guarded(async (ctx) => {
      const parsed = await readWrite(ctx);
      if ('status' in parsed) return parsed;
      const result = putPantry(db, parsed.doc, parsed.baseRev);
      return result.ok ? json({ rev: result.rev }) : json(result.conflict, 409);
    }),
  );

  const server = createServer((req, res) => {
    void router.handle(req, res);
  });
  return { server, db };
}

function fromEnv(): Config {
  const required = (name: string): string => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} is not set (see /etc/plan/env)`);
    return value;
  };
  return {
    dbPath: required('DB_PATH'),
    rpId: required('RP_ID'),
    origin: required('ORIGIN'),
    setupToken: required('SETUP_TOKEN'),
    secureCookies: true,
  };
}

if (import.meta.main) {
  const port = Number(process.env['PORT'] ?? 8787);
  const { server } = createApp(fromEnv());
  server.listen(port, '127.0.0.1', () => {
    console.log(`plan api on http://127.0.0.1:${port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
