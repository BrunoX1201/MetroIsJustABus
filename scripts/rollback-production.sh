#!/usr/bin/env bash
set -euo pipefail

state_dir=/srv/metro/state
edge_dir=/srv/metro/edge
monitoring_targets=/srv/metro/monitoring/targets.json
# Monitoring is opt-in. Failure to publish discovery must never leave rollback half-committed.
update_monitoring_targets() {
  local color=$1
  if ! node scripts/monitoring-targets.mjs "$color" "$monitoring_targets"; then
    printf 'Warning: monitoring targets not updated for %s.\n' "$color" >&2
  fi
}
app_compose() {
  local color=$1 tag=$2
  shift 2
  COLOR=$color IMAGE_TAG=$tag GITHUB_SHA=${tag#sha-} docker compose -p "metro-prod-$color" -f deploy/prod/app.compose.yaml "$@"
}
set_edge_color() {
  local color=$1
  printf 'set $active_frontend http://metro-%s-frontend:80;\n' "$color" > "$edge_dir/active.conf.tmp"
  mv "$edge_dir/active.conf.tmp" "$edge_dir/active.conf"
  docker exec metro-prod-edge nginx -s reload
}
source scripts/worker-handoff.sh
lock_production_state
for file in active-color active-tag previous-color previous-tag; do
  if [[ ! -s $state_dir/$file ]]; then echo "Missing production state: $file" >&2; exit 1; fi
done
current_color=$(<"$state_dir/active-color")
current_tag=$(<"$state_dir/active-tag")
previous_color=$(<"$state_dir/previous-color")
previous_tag=$(<"$state_dir/previous-tag")
if [[ $previous_color != blue && $previous_color != green ]] ||
   [[ $current_color != blue && $current_color != green ]] ||
   [[ $previous_color == "$current_color" ]] ||
   [[ ! $previous_tag =~ ^sha-[0-9a-f]{40}$ ]] ||
   [[ ! $current_tag =~ ^sha-[0-9a-f]{40}$ ]]; then
  echo 'Invalid production rollback state.' >&2; exit 1
fi
prepare_worker_handoff "$current_color" "$previous_color" "$current_tag"

app_compose "$previous_color" "$previous_tag" config --quiet
app_compose "$previous_color" "$previous_tag" up -d --no-build --wait
docker exec "metro-$previous_color-core-api" node -e '
  (async () => {
    for (const [url, service] of [
      ["http://metro-'"$previous_color"'-frontend/health", "frontend"],
      ["http://metro-'"$previous_color"'-frontend/api/health", "core-api"],
      ["http://metro-'"$previous_color"'-frontend/api/notifications/health", "notification-service"]
    ]) {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const body = await response.json();
      if (!response.ok || body.status !== "ok" || body.service !== service) throw new Error(url + " failed");
    }
    const page = await fetch("http://metro-'"$previous_color"'-frontend/", { signal: AbortSignal.timeout(5000) });
    if (!page.ok || !(await page.text()).includes("MetroIsJustABus")) throw new Error("frontend page failed");
  })().catch(error => { console.error(error); process.exit(1); });'

if ! handoff_worker_owner "$current_color" "$current_tag" "$previous_color" "$previous_tag"; then
  echo 'Could not transfer the workers for rollback.' >&2
  exit 1
fi

umask 077
if ! set_edge_color "$previous_color"; then
  edge_restore_failed=false
  set_edge_color "$current_color" || edge_restore_failed=true
  if [[ $workers_enabled == on ]]; then restore_worker_owner "$current_color" "$current_tag" "$previous_color" || true; fi
  if [[ $edge_restore_failed == true ]]; then touch "$state_dir/handoff-in-progress"; fi
  echo 'Could not switch the production proxy during rollback.' >&2
  exit 1
fi
if ! SMOKE_BASE_URL=http://127.0.0.1 SMOKE_CHECK_MONITORING=off SMOKE_CHECK_VALIDATION=off node scripts/smoke.mjs; then
  edge_restore_failed=false
  set_edge_color "$current_color" || edge_restore_failed=true
  if [[ $workers_enabled == on ]]; then restore_worker_owner "$current_color" "$current_tag" "$previous_color" || true; fi
  if [[ $edge_restore_failed == true ]]; then touch "$state_dir/handoff-in-progress"; fi
  exit 1
fi

printf '%s\n' "$previous_color" > "$state_dir/active-color"
printf '%s\n' "$previous_tag" > "$state_dir/active-tag"
printf '%s\n' "${previous_tag#sha-}" > "$state_dir/installed-commit"
rm "$state_dir/previous-color" "$state_dir/previous-tag"
complete_worker_handoff
update_monitoring_targets "$previous_color"
printf '%s %s rollback color=%s\n' "$(date -u +%FT%TZ)" "$previous_tag" "$previous_color" >> "$state_dir/deployments.log"
echo "Production image restored: $previous_tag ($previous_color)"
