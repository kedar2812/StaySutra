#!/usr/bin/env bash
#
# Deploy. Pull, build, migrate, restart, health check, and roll back on failure.
# The rollback is the point — a deploy that leaves the site down is worse than
# no deploy. DPR §14.1
#
# Usage:  ./deploy.sh
#
set -Eeuo pipefail

cd "$(dirname "$0")"

APP=app
# Compose names it <project>-<service>. Spelled out because `docker compose
# config --images app` also lists Postgres, in no fixed order.
APP_IMAGE=staysutra-app
HEALTH_URL="http://127.0.0.1:3000/api/health"
HEALTH_TRIES=20
PREVIOUS_IMAGE=""

log()  { printf '\n\033[1m→ %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2; }

rollback() {
  fail "Deploy failed."
  if [[ -n "$PREVIOUS_IMAGE" ]]; then
    log "Rolling back to $PREVIOUS_IMAGE"
    docker tag "$PREVIOUS_IMAGE" "$APP_IMAGE"
    docker compose up -d "$APP"
    if wait_for_health; then
      fail "Rolled back. The site is up on the previous build. Investigate before retrying."
    else
      fail "ROLLBACK ALSO UNHEALTHY. The site may be down — check 'docker compose logs app'."
    fi
  else
    fail "No previous image to roll back to. Check 'docker compose logs app'."
  fi
  exit 1
}

wait_for_health() {
  for _ in $(seq 1 "$HEALTH_TRIES"); do
    if docker compose exec -T "$APP" node -e \
      "fetch('$HEALTH_URL').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
      return 0
    fi
    sleep 3
  done
  return 1
}

trap rollback ERR

log "Checking the working tree is clean"
if [[ -n "$(git status --porcelain)" ]]; then
  fail "Uncommitted changes on the server. Commit or stash them first."
  exit 1
fi

log "Tagging the current image so we can roll back"
CURRENT_ID="$(docker compose images -q "$APP" 2>/dev/null || true)"
if [[ -n "$CURRENT_ID" ]]; then
  PREVIOUS_IMAGE="staysutra-app:rollback-$(date +%Y%m%d-%H%M%S)"
  docker tag "$CURRENT_ID" "$PREVIOUS_IMAGE"
  echo "  $PREVIOUS_IMAGE"
fi

log "Pulling"
BEFORE="$(git rev-parse HEAD)"
git pull --ff-only

log "Building"
docker compose build "$APP" seed

log "Applying migrations"
# Before the new app starts, so it never runs against an old schema. Uses the
# builder image (the `seed` service), which has the pinned Prisma CLI; the
# runtime image has no node_modules/.bin, so `npx prisma` there would fetch
# whatever Prisma is newest. migrate deploy only applies committed migrations.
# It never resets and never drops data — unlike `migrate dev`, which must not
# touch production.
docker compose run --rm -T seed npx prisma migrate deploy

log "Starting"
docker compose up -d "$APP"

log "Waiting for health"
if ! wait_for_health; then
  false   # hands control to the ERR trap, which rolls back
fi

trap - ERR

# The Caddyfile is mounted as a single file, so a pull that changes it leaves
# the running container on the old copy until it is recreated.
if ! git diff --quiet "$BEFORE" HEAD -- Caddyfile; then
  log "Caddyfile changed, checking and reloading Caddy"
  docker compose run --rm -T --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile \
    && docker compose up -d --no-deps --force-recreate caddy \
    || fail "The new Caddyfile is not valid. Caddy is still running the old one."
else
  # A no-op unless docker-compose.yml changed something about it.
  docker compose up -d --no-deps caddy
fi

log "Cleaning up old rollback tags (keeping the last 3)"
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep '^staysutra-app:rollback-' \
  | sort -r | tail -n +4 \
  | xargs -r docker rmi 2>/dev/null || true
docker image prune -f >/dev/null || true
docker builder prune -f --filter until=168h >/dev/null || true

printf '\n\033[32m✓ Deployed. %s\033[0m\n\n' "$(git rev-parse --short HEAD)"
