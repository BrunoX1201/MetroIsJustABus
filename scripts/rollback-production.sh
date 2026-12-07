#!/usr/bin/env bash
set -euo pipefail

state_dir=/srv/metro/state
if [[ ! -s $state_dir/previous-tag || ! -s $state_dir/active-tag ]]; then
  echo 'No previous production image is recorded.' >&2
  exit 1
fi
current_tag="$(<"$state_dir/active-tag")"
previous_tag="$(<"$state_dir/previous-tag")"
if [[ ! $previous_tag =~ ^sha-[0-9a-f]{40}$ ]]; then
  echo 'Previous image tag is invalid.' >&2
  exit 1
fi

export IMAGE_TAG="$previous_tag" GITHUB_SHA="${previous_tag#sha-}"
app=(docker compose -p metro-prod-app -f deploy/prod/app.compose.yaml)
"${app[@]}" pull
"${app[@]}" up -d --no-build --wait
SMOKE_BASE_URL=http://127.0.0.1 node scripts/smoke.mjs

umask 077
printf '%s\n' "$previous_tag" > "$state_dir/active-tag"
printf '%s\n' "$current_tag" > "$state_dir/previous-tag"
printf '%s\n' "$GITHUB_SHA" > "$state_dir/installed-commit"
printf '%s %s rollback\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" >> "$state_dir/deployments.log"
echo "Production image restored: $IMAGE_TAG"
