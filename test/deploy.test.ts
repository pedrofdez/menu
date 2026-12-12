// The deploy files have to agree with each other and with the code: a typo in a
// path here is only found at three in the morning otherwise.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, root), 'utf8');
const has = (name: string): boolean => existsSync(new URL(name, root));

test('deploy.sh is valid bash, strict, and can roll back', () => {
  execFileSync('bash', ['-n', fileURLToPath(new URL('scripts/deploy.sh', root))]);
  const sh = read('scripts/deploy.sh');
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /rolling back/, 'a failed health check has to undo the switch');
  assert.match(sh, /ln -sfn '\$previous'/, 'and point the symlink back');
  // `readlink -f` answers with the path it was given even when nothing is
  // there, which once pointed current at itself and left the service in a
  // restart loop.
  assert.doesNotMatch(sh, /readlink -f/, 'readlink -f cannot tell "no release yet" apart');
  assert.match(sh, /\[ -d '\$previous' \]/, 'only roll back to a release that is still there');
  assert.match(sh, /npm ci --omit=dev/);
  assert.match(sh, /tail -n \+\$\(\(KEEP \+ 1\)\)/, 'old releases are pruned');
  // eslint-disable-next-line no-bitwise
  assert.ok(statSync(new URL('scripts/deploy.sh', root)).mode & 0o111, 'and it is executable');
});

test('the service units point at files that exist', () => {
  const service = read('deploy/plan.service');
  const exec = /ExecStart=\/usr\/bin\/node (\S+)/.exec(service)?.[1];
  assert.equal(exec, 'server/main.ts');
  assert.ok(has(exec as string), `${exec} is not in the repo`);
  assert.match(service, /EnvironmentFile=\/etc\/plan\/env/);
  assert.match(service, /ReadWritePaths=\/var\/lib\/plan/);
  assert.match(service, /User=plan/);

  const backup = read('deploy/plan-backup.service');
  const backupExec = /ExecStart=\/usr\/bin\/node (\S+)/.exec(backup)?.[1];
  assert.equal(backupExec, 'scripts/backup.ts');
  assert.ok(has(backupExec as string));
  assert.match(backup, /Type=oneshot/);

  const timer = read('deploy/plan-backup.timer');
  assert.match(timer, /OnCalendar=/);
  assert.match(timer, /Persistent=true/, 'a missed night still runs');
  assert.match(timer, /WantedBy=timers\.target/);
});

test('the env example covers every variable the server insists on', () => {
  const main = read('server/main.ts');
  const required = [...main.matchAll(/required\('([A-Z_]+)'\)/g)].map((m) => m[1] as string);
  assert.ok(required.length >= 4, 'expected DB_PATH, RP_ID, ORIGIN and SETUP_TOKEN');
  const env = read('deploy/env.example');
  for (const name of required) {
    assert.match(env, new RegExp(`^${name}=`, 'm'), `${name} is missing from deploy/env.example`);
  }
  assert.match(env, /^PORT=(\d+)$/m);
  // Backups read their own three, with defaults, but the example should say so.
  for (const name of ['DB_PATH']) assert.match(env, new RegExp(`^${name}=`, 'm'));
});

test('Caddy proxies to the port the server listens on, and serves the built app', () => {
  const caddy = read('deploy/Caddyfile.snippet');
  const port = /reverse_proxy 127\.0\.0\.1:(\d+)/.exec(caddy)?.[1];
  const envPort = /^PORT=(\d+)$/m.exec(read('deploy/env.example'))?.[1];
  assert.equal(port, envPort, 'the Caddy snippet and the env file disagree about the port');
  assert.match(caddy, /handle \/api\/\*/);
  assert.match(caddy, /handle \/healthz/);
  assert.match(caddy, /root \* \/srv\/plan\/current\/dist/);
  assert.match(caddy, /header \/sw\.js Cache-Control "no-cache"/, 'or the app can never update');
  // The box serves other subdomains, so the site is a drop-in file, not the
  // whole Caddyfile.
  assert.match(caddy, /\/etc\/caddy\/sites\//, 'say where it is installed');
  assert.match(read('deploy/README.md'), /import \/etc\/caddy\/sites\/\*\.caddy/);
});

test('the deploy README says how to do the parts a script cannot', () => {
  const readme = read('deploy/README.md');
  assert.match(readme, /useradd/);
  assert.match(readme, /\/var\/lib\/plan/);
  assert.match(readme, /SETUP_TOKEN/);
  assert.match(readme, /Home Screen/, 'the passkey has to be created inside the installed app');
});
