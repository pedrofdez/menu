# Plan nutricional

A single-user web app for following a nutritionist's weekly plan. It is added
to the Home Screen of one iPhone, unlocked with a passkey, and served from a
small VPS. Everything on screen is in Spanish; the code is in English.

<p>
  <img src="docs/screens/hoy.jpg" alt="Hoy" width="260">
  <img src="docs/screens/semana.jpg" alt="Semana" width="260">
  <img src="docs/screens/despensa.jpg" alt="Despensa" width="260">
</p>

The plan itself is a month of food: fourteen dishes, three breakfasts, three
mid-morning options, a snack, and the rules for swapping one ingredient for
another. The app turns that into five screens:

| Screen | What it answers |
| --- | --- |
| **Hoy** | What do I eat now? One photo per meal, swiped sideways, with the amounts under it |
| **Semana** | What is left this week, and what can I move to another day? |
| **Plato** | How do I cook this, and what can I swap? |
| **Compra** | What do I buy for the next few days, ticked off in the shop |
| **Despensa** | What is at home, and which dishes that already covers |

## How it is built

The phone does the work and the server keeps the copy. Every rule runs in the
browser, so the app works in the supermarket with no signal; the server only
checks the passkey and stores two documents.

```
core/     the rules: swaps, the week, the pantry, the shopping list
          pure TypeScript — no DOM, no Node, no I/O — and fully tested
web/      the app: lit-html templates, one store, IndexedDB, a service worker
server/   one Node process: passkey login, the week, the pantry. Plain SQL
data/     the plan as JSON, the single source of what the nutritionist wrote
scripts/  build, dev server, backup, deploy, fonts and icons
deploy/   systemd units, the Caddy snippet and the release script
test/     node:test, run against the real plan file
```

Deliberate constraints: no React, no ORM, no Docker, no build step on the
server. Node runs the TypeScript directly through type stripping, SQLite
through `node:sqlite`, and the only runtime dependencies are `lit-html`,
`idb-keyval` and `@simplewebauthn`. `esbuild` bundles the browser code; the
whole installed shell is about 115 kB plus the fonts.

## Running it

```sh
npm install
node scripts/build.ts       # writes dist/
node scripts/dev.ts         # serves dist/ and the API on http://localhost:8080
```

The first launch needs the one-time setup link, the same as in production:
<http://localhost:8080/?setup=dev>. The database is `./local.db`;
`node scripts/dev.ts --fresh` throws it away and starts over, which is what to
do when it holds a passkey this device does not have.

```sh
npm test                    # node --test
npm run typecheck           # tsc --noEmit
```

## Deploying

One Node process behind Caddy, no containers. `deploy/README.md` has the
one-time root setup; `scripts/deploy.sh` builds, copies, flips the `current`
symlink, checks `/healthz` and rolls back if that fails. A systemd timer runs
`scripts/backup.ts` nightly: a consistent copy of the database, verified and
collapsed to a single file, then sent off the box.

Registration is open only while no passkey exists, or once `SETUP_TOKEN` has
been rotated — which is how a lost phone gets back in.

## Not in this repository

The implementation brief and the design handovers live in the working copy
only: they name people and describe the server. The nutritionist's original
PDF is not here either; `data/plan-nov26.json` is a transcription of it and
carries a `_verify` list of the amounts worth checking against the original.
The cooking times and the recipe steps are suggestions written for this app,
not part of the plan.
