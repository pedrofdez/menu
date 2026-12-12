# Plan nutricional app

The full brief is in PLAN.md, which is deliberately not in the repository: it
names people and the server, so it lives in the working copy only. Read it
before any task and work phase by phase (section 11), ticking tasks off as you
finish them.

- No React, no ORM, no Docker.
- Runtime deps allowed: `lit-html`, `idb-keyval`, `@simplewebauthn/browser`,
  `@simplewebauthn/server`. Ask before adding anything else.
- core/ stays pure and tested; run `node --test` before each commit.
- UI copy in Spanish; code and commit messages in English.
