#!/usr/bin/env bash
set -euo pipefail

state_dir=/srv/metro/state
edge_dir=/srv/metro/edge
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

export COLOR=$previous_color IMAGE_TAG=$previous_tag GITHUB_SHA=${previous_tag#sha-}
app=(docker compose -p "metro-prod-$previous_color" -f deploy/prod/app.compose.yaml)
"${app[@]}" config --quiet
"${app[@]}" up -d --no-build --wait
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

umask 077
printf 'set $active_frontend http://metro-%s-frontend:80;\n' "$previous_color" > "$edge_dir/active.conf.tmp"
mv "$edge_dir/active.conf.tmp" "$edge_dir/active.conf"
docker exec metro-prod-edge nginx -s reload
if ! SMOKE_BASE_URL=http://127.0.0.1 node scripts/smoke.mjs; then
  printf 'set $active_frontend http://metro-%s-frontend:80;\n' "$current_color" > "$edge_dir/active.conf.tmp"
  mv "$edge_dir/active.conf.tmp" "$edge_dir/active.conf"
  docker exec metro-prod-edge nginx -s reload
  "${app[@]}" stop || true
  exit 1
fi

printf '%s\n' "$previous_color" > "$state_dir/active-color"
printf '%s\n' "$previous_tag" > "$state_dir/active-tag"
printf '%s\n' "${previous_tag#sha-}" > "$state_dir/installed-commit"
rm "$state_dir/previous-color" "$state_dir/previous-tag"
COLOR=$current_color IMAGE_TAG=$current_tag GITHUB_SHA=${current_tag#sha-} docker compose -p "metro-prod-$current_color" -f deploy/prod/app.compose.yaml stop
printf '%s %s rollback color=%s\n' "$(date -u +%FT%TZ)" "$previous_tag" "$previous_color" >> "$state_dir/deployments.log"
echo "Production image restored: $previous_tag ($previous_color)"
