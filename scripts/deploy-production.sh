#!/usr/bin/env bash
set -euo pipefail

required=(IMAGE_PREFIX IMAGE_TAG GITHUB_SHA POSTGRES_PASSWORD CORE_DB_PASSWORD VALIDATION_DB_PASSWORD NOTIFICATIONS_DB_PASSWORD RABBITMQ_PASSWORD AUTH_JWT_SECRET SERVICE_TOKEN)
for name in "${required[@]}"; do
  if [[ -z ${!name:-} ]]; then
    echo "Missing production setting: $name" >&2
    exit 1
  fi
done
if [[ ! $GITHUB_SHA =~ ^[0-9a-f]{40}$ || $IMAGE_TAG != "sha-$GITHUB_SHA" ]]; then
  echo 'IMAGE_TAG must identify GITHUB_SHA.' >&2
  exit 1
fi
for name in CORE_DB_PASSWORD VALIDATION_DB_PASSWORD NOTIFICATIONS_DB_PASSWORD RABBITMQ_PASSWORD; do
  if [[ ! ${!name} =~ ^[0-9a-f]{64}$ ]]; then
    echo "$name must be 64 lowercase hex characters." >&2
    exit 1
  fi
done

umask 077
state_dir=/srv/metro/state
backup_dir=/srv/metro/backups
mkdir -p "$state_dir" "$backup_dir"
infra=(docker compose -p metro-prod-infra -f deploy/prod/infra.compose.yaml)
app=(docker compose -p metro-prod-app -f deploy/prod/app.compose.yaml)
"${infra[@]}" config --quiet
"${app[@]}" config --quiet
"${infra[@]}" up -d --wait

backup_id="$(date -u +%Y%m%dT%H%M%SZ)-$GITHUB_SHA"
for database in metro_core metro_validation metro_notifications; do
  docker exec metro-prod-postgres pg_dump -U postgres -Fc "$database" > "$backup_dir/$database-$backup_id.dump"
done

previous_tag=''
if [[ -f $state_dir/active-tag ]]; then
  previous_tag="$(<"$state_dir/active-tag")"
fi

if "${app[@]}" pull &&
   "${app[@]}" up -d --no-build --wait &&
   SMOKE_BASE_URL=http://127.0.0.1 node scripts/smoke.mjs; then
  if [[ -n $previous_tag && $previous_tag != "$IMAGE_TAG" ]]; then
    printf '%s\n' "$previous_tag" > "$state_dir/previous-tag"
  fi
  printf '%s\n' "$IMAGE_TAG" > "$state_dir/active-tag.tmp"
  mv "$state_dir/active-tag.tmp" "$state_dir/active-tag"
  printf '%s\n' "$GITHUB_SHA" > "$state_dir/installed-commit"
  printf '%s %s success\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" >> "$state_dir/deployments.log"
  echo "Production deployment verified: $IMAGE_TAG"
else
  echo 'Production deployment failed; database backups were retained.' >&2
  printf '%s %s failed\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" >> "$state_dir/deployments.log"
  if [[ -n $previous_tag && $previous_tag != "$IMAGE_TAG" ]]; then
    export IMAGE_TAG="$previous_tag" GITHUB_SHA="${previous_tag#sha-}"
    if "${app[@]}" up -d --no-build --wait &&
       SMOKE_BASE_URL=http://127.0.0.1 node scripts/smoke.mjs; then
      echo "Previous image restored: $previous_tag" >&2
    else
      echo 'Image rollback failed. Restore the matching database dumps before reopening service.' >&2
    fi
  fi
  exit 1
fi
