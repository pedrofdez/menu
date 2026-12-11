// A small router over node:http: method, path with :params, JSON in and out.

import type { IncomingMessage, ServerResponse } from 'node:http';

export interface Ctx {
  req: IncomingMessage;
  url: URL;
  params: Record<string, string>;
  cookies: Record<string, string>;
  /** The parsed JSON body, or undefined when there is none. */
  json(): Promise<unknown>;
}

export interface Reply {
  status: number;
  body?: unknown;
  text?: string;
  headers?: Record<string, string | string[]>;
}

export type Handler = (ctx: Ctx) => Reply | Promise<Reply>;

export const json = (body: unknown, status = 200): Reply => ({ status, body });
export const error = (status: number, message: string): Reply => ({ status, body: { error: message } });

const MAX_BODY = 1_000_000; // a week document is a few kB; this is plenty

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim());
  }
  return out;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new Error('body too large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
}

export interface Router {
  add(method: string, pattern: string, handler: Handler): void;
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
}

export function createRouter(): Router {
  const routes: Route[] = [];

  const match = (route: Route, parts: string[]): Record<string, string> | null => {
    if (route.parts.length !== parts.length) return null;
    const params: Record<string, string> = {};
    for (let i = 0; i < parts.length; i++) {
      const expected = route.parts[i] as string;
      const actual = parts[i] as string;
      if (expected.startsWith(':')) params[expected.slice(1)] = decodeURIComponent(actual);
      else if (expected !== actual) return null;
    }
    return params;
  };

  return {
    add(method, pattern, handler) {
      routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
    },

    async handle(req, res) {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const parts = url.pathname.split('/').filter(Boolean);
      let reply: Reply = error(404, 'not found');
      let allowed = false;

      for (const route of routes) {
        const params = match(route, parts);
        if (!params) continue;
        allowed = true;
        if (route.method !== (req.method ?? 'GET')) continue;
        const ctx: Ctx = {
          req,
          url,
          params,
          cookies: parseCookies(req.headers.cookie),
          json: () => readBody(req),
        };
        try {
          reply = await route.handler(ctx);
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : 'error';
          reply = message === 'body too large'
            ? error(413, message)
            : cause instanceof SyntaxError
              ? error(400, 'bad json')
              : error(500, 'server error');
          if (reply.status === 500) console.error('request failed', cause);
        }
        break;
      }
      if (!allowed) reply = error(404, 'not found');

      const headers: Record<string, string | string[]> = { ...reply.headers };
      let payload: string;
      if (reply.text !== undefined) {
        payload = reply.text;
        headers['content-type'] = 'text/plain; charset=utf-8';
      } else {
        payload = JSON.stringify(reply.body ?? null);
        headers['content-type'] = 'application/json; charset=utf-8';
      }
      headers['cache-control'] = 'no-store';
      res.writeHead(reply.status, headers);
      res.end(payload);
    },
  };
}
