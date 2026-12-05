#!/usr/bin/env bash
set -euo pipefail

: "${IMAGE_PREFIX:?IMAGE_PREFIX is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${GITHUB_SHA:?GITHUB_SHA is required}"
: "${CORE_DATABASE_URL:?CORE_DATABASE_URL is required}"
: "${NOTIFICATION_DATABASE_URL:?NOTIFICATION_DATABASE_URL is required}"
: "${RABBITMQ_URL:?RABBITMQ_URL is required}"
: "${AUTH_JWT_SECRET:?AUTH_JWT_SECRET is required}"

if [[ "$IMAGE_TAG" != "sha-$GITHUB_SHA" || ! "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Production image tag must match the full commit SHA' >&2
  exit 1
fi

umask 077
state_dir="${XDG_STATE_HOME:-$HOME/.local/state}/metroisjustabus/production"
mkdir -p "$state_dir/backups"
state_file="$state_dir/image-tag"
previous_tag=''
if [[ -f "$state_file" ]]; then previous_tag="$(<"$state_file")"; fi
backup_id="$(date -u +%Y%m%dT%H%M%SZ)-$GITHUB_SHA"
pg_dump --format=custom --file="$state_dir/backups/core-$backup_id.dump" "$CORE_DATABASE_URL"
pg_dump --format=custom --file="$state_dir/backups/notifications-$backup_id.dump" "$NOTIFICATION_DATABASE_URL"

compose=(docker compose -f compose.production.yaml)
if "${compose[@]}" pull &&
   "${compose[@]}" up -d --no-build --wait &&
   node scripts/smoke-production.mjs; then
  printf '%s\n' "$IMAGE_TAG" > "$state_file.tmp"
  mv "$state_file.tmp" "$state_file"
  printf '%s\n' "$GITHUB_SHA" > "$state_dir/installed-commit"
  echo "Production deployment verified: $GITHUB_SHA"
else
  echo 'Production deployment failed; previous database backups are retained.' >&2
  if [[ -n "$previous_tag" && "$previous_tag" != "$IMAGE_TAG" ]]; then
    export IMAGE_TAG="$previous_tag" GITHUB_SHA="${previous_tag#sha-}"
    "${compose[@]}" up -d --no-build --wait &&
      node scripts/smoke-production.mjs || echo 'Image rollback also failed; manual database restoration is required.' >&2
  fi
  exit 1
fi
