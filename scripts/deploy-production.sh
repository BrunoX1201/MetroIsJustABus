#!/usr/bin/env bash
set -euo pipefail

required=(IMAGE_PREFIX IMAGE_TAG GITHUB_SHA POSTGRES_PASSWORD CORE_DB_PASSWORD VALIDATION_DB_PASSWORD NOTIFICATIONS_DB_PASSWORD RABBITMQ_PASSWORD AUTH_JWT_SECRET SERVICE_TOKEN)
for name in "${required[@]}"; do
  if [[ -z ${!name:-} ]]; then echo "Missing production setting: $name" >&2; exit 1; fi
done
if [[ ! $GITHUB_SHA =~ ^[0-9a-f]{40}$ || $IMAGE_TAG != "sha-$GITHUB_SHA" ]]; then
  echo 'IMAGE_TAG must identify GITHUB_SHA.' >&2; exit 1
fi
for name in CORE_DB_PASSWORD VALIDATION_DB_PASSWORD NOTIFICATIONS_DB_PASSWORD RABBITMQ_PASSWORD; do
  if [[ ! ${!name} =~ ^[0-9a-f]{64}$ ]]; then echo "$name must be 64 lowercase hex characters." >&2; exit 1; fi
done

umask 077
state_dir=/srv/metro/state
backup_dir=/srv/metro/backups
edge_dir=/srv/metro/edge
mkdir -p "$state_dir" "$backup_dir" "$edge_dir"
monitoring_targets=/srv/metro/monitoring/targets.json
# Monitoring is opt-in. Failure to publish discovery must never interrupt a deployment.
update_monitoring_targets() {
  local color=$1
  if ! node scripts/monitoring-targets.mjs "$color" "$monitoring_targets"; then
    printf 'Warning: monitoring targets not updated for %s.\n' "$color" >&2
  fi
}
infra=(docker compose -p metro-prod-infra -f deploy/prod/infra.compose.yaml)
app_compose() {
  local color=$1 tag=$2
  shift 2
  COLOR=$color IMAGE_TAG=$tag GITHUB_SHA=${tag#sha-} docker compose -p "metro-prod-$color" -f deploy/prod/app.compose.yaml "$@"
}
source scripts/worker-handoff.sh
# FD-07/DD-09: create-staff is the only way a staff account is born; it is idempotent.
# shortcut: unset STAFF_EMAIL/STAFF_PASSWORD only warns so deploys work before the secrets exist; make it required once they do.
create_staff() {
  if [[ -z ${STAFF_EMAIL:-} || -z ${STAFF_PASSWORD:-} ]]; then
    echo '::warning::STAFF_EMAIL/STAFF_PASSWORD not set; no staff account created.' >&2
    return 0
  fi
  app_compose "$@" run --rm --no-deps -e STAFF_EMAIL -e STAFF_PASSWORD core-api node backend/core-api/dist/scripts/create-staff.js
}
lock_production_state
set_edge_color() {
  local color=$1
  printf 'set $active_frontend http://metro-%s-frontend:80;\n' "$color" > "$edge_dir/active.conf.tmp"
  mv "$edge_dir/active.conf.tmp" "$edge_dir/active.conf"
  docker exec metro-prod-edge nginx -s reload
}
smoke_color() {
  local color=$1
  docker exec "metro-$color-core-api" node -e '
    (async () => {
      for (const [url, service] of [
        ["http://metro-'"$color"'-frontend/health", "frontend"],
        ["http://metro-'"$color"'-frontend/api/health", "core-api"],
        ["http://metro-'"$color"'-frontend/api/notifications/health", "notification-service"]
      ]) {
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        const body = await response.json();
        if (!response.ok || body.status !== "ok" || body.service !== service) throw new Error(url + " failed");
      }
      const page = await fetch("http://metro-'"$color"'-frontend/", { signal: AbortSignal.timeout(5000) });
      if (!page.ok || !(await page.text()).includes("MetroIsJustABus")) throw new Error("frontend page failed");
    })().catch(error => { console.error(error); process.exit(1); });'
}

active_color=green
active_tag=''
if [[ -s $state_dir/active-color ]]; then
  active_color=$(<"$state_dir/active-color")
  active_tag=$(<"$state_dir/active-tag")
fi
if [[ $active_color != blue && $active_color != green ]]; then echo 'Invalid active production color.' >&2; exit 1; fi
if [[ -n $active_tag && ! $active_tag =~ ^sha-[0-9a-f]{40}$ ]]; then echo 'Invalid active production tag.' >&2; exit 1; fi
update_monitoring_targets "$active_color"
if [[ $active_color == blue ]]; then target_color=green; else target_color=blue; fi
prepare_worker_handoff "$active_color" "$target_color" "$active_tag"
if [[ -n $active_tag && $active_tag == "$IMAGE_TAG" && ( $workers_enabled == off || $previous_workers_on == true ) ]]; then
  echo 'This image and worker mode are already active.' >&2
  exit 0
fi

if [[ ! -s $edge_dir/active.conf ]]; then
  printf 'set $active_frontend http://metro-%s-frontend:80;\n' "$active_color" > "$edge_dir/active.conf"
fi
"${infra[@]}" config --quiet
app_compose "$target_color" "$IMAGE_TAG" config --quiet
"${infra[@]}" up -d --wait
set_edge_color "$active_color"

backup_id="$(date -u +%Y%m%dT%H%M%SZ)-$GITHUB_SHA"
for database in metro_core metro_validation metro_notifications; do
  docker exec metro-prod-postgres pg_dump -U postgres -Fc "$database" > "$backup_dir/$database-$backup_id.dump"
done

# ADR-0010: one migrator per database, after the backups and before the target color starts.
if ! app_compose "$target_color" "$IMAGE_TAG" pull ||
   ! app_compose "$target_color" "$IMAGE_TAG" run --rm --no-deps core-api node backend/core-api/dist/migrate.js ||
   ! app_compose "$target_color" "$IMAGE_TAG" run --rm --no-deps notification-service node backend/notification-service/dist/migrate.js ||
   ! app_compose "$target_color" "$IMAGE_TAG" run --rm --no-deps core-api node backend/core-api/dist/seed-network.js ||
   ! create_staff "$target_color" "$IMAGE_TAG" ||
   ! app_compose "$target_color" "$IMAGE_TAG" up -d --no-build --wait ||
   ! smoke_color "$target_color"; then
  app_compose "$target_color" "$IMAGE_TAG" logs --tail=80 >&2 || true
  app_compose "$target_color" "$IMAGE_TAG" stop || true
  printf '%s %s failed-before-switch\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" >> "$state_dir/deployments.log"
  exit 1
fi

if ! handoff_worker_owner "$active_color" "$active_tag" "$target_color" "$IMAGE_TAG"; then
  app_compose "$target_color" "$IMAGE_TAG" stop || true
  echo 'Could not transfer the production workers.' >&2
  exit 1
fi

if ! set_edge_color "$target_color"; then
  edge_restore_failed=false
  set_edge_color "$active_color" || edge_restore_failed=true
  if [[ $workers_enabled == on ]]; then restore_worker_owner "$active_color" "$active_tag" "$target_color" || true; fi
  if [[ $edge_restore_failed == true ]]; then touch "$state_dir/handoff-in-progress"; fi
  app_compose "$target_color" "$IMAGE_TAG" stop || true
  echo 'Could not switch the production proxy.' >&2
  exit 1
fi
if ! SMOKE_BASE_URL=http://127.0.0.1 node scripts/smoke.mjs; then
  edge_restore_failed=false
  set_edge_color "$active_color" || edge_restore_failed=true
  if [[ $workers_enabled == on ]]; then restore_worker_owner "$active_color" "$active_tag" "$target_color" || true; fi
  if [[ $edge_restore_failed == true ]]; then touch "$state_dir/handoff-in-progress"; fi
  app_compose "$target_color" "$IMAGE_TAG" stop || true
  printf '%s %s failed-after-switch\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" >> "$state_dir/deployments.log"
  exit 1
fi

printf '%s\n' "$target_color" > "$state_dir/active-color"
printf '%s\n' "$IMAGE_TAG" > "$state_dir/active-tag"
printf '%s\n' "$GITHUB_SHA" > "$state_dir/installed-commit"
if [[ -n $active_tag ]]; then
  printf '%s\n' "$active_color" > "$state_dir/previous-color"
  printf '%s\n' "$active_tag" > "$state_dir/previous-tag"
fi
complete_worker_handoff
update_monitoring_targets "$target_color"
printf '%s %s success color=%s\n' "$(date -u +%FT%TZ)" "$IMAGE_TAG" "$target_color" >> "$state_dir/deployments.log"

for database in metro_core metro_validation metro_notifications; do
  mapfile -t old_backups < <(find "$backup_dir" -maxdepth 1 -type f -name "$database-*.dump" -print | sort | head -n -10)
  if (("${#old_backups[@]}")); then rm -- "${old_backups[@]}"; fi
done
echo "Production deployment verified: $IMAGE_TAG ($target_color)"
