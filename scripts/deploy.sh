#!/usr/bin/env bash
# Build here, ship to the VPS, flip the symlink, check /healthz, roll back if it
# fails. Keeps the last five releases (PLAN.md section 10).
#
#   PLAN_HOST=vps PLAN_HEALTH=https://plan.example.com/healthz scripts/deploy.sh
#
# PLAN_HOST is an ssh target whose user owns /srv/plan (the service itself runs
# as 'plan' and only reads from there).
#
# That user needs to restart the service without a password:
#   <user> ALL=(root) NOPASSWD: /usr/bin/systemctl restart plan

set -euo pipefail

HOST="${PLAN_HOST:?set PLAN_HOST, e.g. plan@vps.example.com}"
HEALTH="${PLAN_HEALTH:?set PLAN_HEALTH, e.g. https://plan.example.com/healthz}"
BASE="${PLAN_BASE:-/srv/plan}"
KEEP="${PLAN_KEEP:-5}"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$here"

echo "==> building"
node scripts/build.ts

release="$(date -u +%Y%m%d-%H%M%S)"
target="$BASE/releases/$release"

echo "==> shipping to $HOST:$target"
ssh "$HOST" "mkdir -p '$target/dist' '$target/server' '$target/scripts'"
rsync --archive --delete --quiet dist/ "$HOST:$target/dist/"
rsync --archive --delete --quiet server/ "$HOST:$target/server/"
rsync --archive --quiet scripts/backup.ts "$HOST:$target/scripts/"
rsync --archive --quiet package.json package-lock.json "$HOST:$target/"
ssh "$HOST" "cd '$target' && npm ci --omit=dev --no-audit --no-fund"

# readlink without -f: empty when there is no symlink yet, so the first deploy
# knows it has nothing to roll back to. With -f it answers with the path it was
# given, and the rollback points current at itself.
previous="$(ssh "$HOST" "readlink '$BASE/current' 2>/dev/null || true")"

echo "==> switching to $release"
ssh "$HOST" "ln -sfn '$target' '$BASE/current' && sudo systemctl restart plan"

echo "==> checking $HEALTH"
ok=""
for attempt in 1 2 3 4 5; do
  sleep 2
  if curl --fail --silent --show-error --max-time 5 "$HEALTH" > /dev/null; then
    ok="yes"
    break
  fi
  echo "    not up yet (attempt $attempt)"
done

if [ -z "$ok" ]; then
  echo "==> FAILED: rolling back" >&2
  if [ -n "$previous" ] && ssh "$HOST" "[ -d '$previous' ]"; then
    ssh "$HOST" "ln -sfn '$previous' '$BASE/current' && sudo systemctl restart plan"
    echo "==> back on $(basename "$previous")" >&2
  else
    echo "==> nothing to roll back to: the release stays, the service is down" >&2
  fi
  exit 1
fi

echo "==> keeping the last $KEEP releases"
ssh "$HOST" "cd '$BASE/releases' && ls -1t | tail -n +$((KEEP + 1)) | xargs -r rm -rf"

echo "==> $release is live"
