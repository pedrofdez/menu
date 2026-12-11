// Talking to the Node process behind Caddy. Same origin, cookie session.

export interface ApiResponse {
  status: number;
  body: unknown;
}

export async function api(method: string, path: string, body?: unknown): Promise<ApiResponse> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = text === '' ? null : JSON.parse(text);
  } catch {
    /* /healthz answers in plain text */
  }
  return { status: response.status, body: parsed };
}

export interface AuthState {
  registered: boolean;
  signedIn: boolean;
}

/** What the server thinks; null when it cannot be reached. */
export async function authState(): Promise<AuthState | null> {
  try {
    const response = await api('GET', '/api/auth/state');
    if (response.status !== 200) return null;
    const body = response.body as Partial<AuthState> | null;
    if (!body || typeof body.registered !== 'boolean') return null;
    return { registered: body.registered, signedIn: body.signedIn === true };
  } catch {
    return null;
  }
}
