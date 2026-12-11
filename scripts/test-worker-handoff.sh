#!/usr/bin/env bash
set -euo pipefail

test_root=$(mktemp -d)
trap 'rm -rf "$test_root"' EXIT
mkdir -p "$test_root/bin"

cat > "$test_root/bin/docker" <<'STUB'
#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "$TEST_COMMAND_LOG"
if [[ ${1:-} == inspect ]]; then
  name=${*: -1}
  [[ -f $TEST_WORKER_STATE/$name ]] || exit 1
  cat "$TEST_WORKER_STATE/$name"
elif [[ ${1:-} == stop ]]; then
  for name in "$@"; do [[ $name == metro-*-worker ]] && rm -f "$TEST_WORKER_STATE/$name"; done
elif [[ ${1:-} == compose && " $* " == *' core-worker notification-worker '* ]]; then
  color=''
  for ((i=1; i<=$#; i++)); do
    if [[ ${!i} == -p ]]; then next=$((i+1)); color=${!next#metro-prod-}; break; fi
  done
  if [[ " $* " == *' up '* ]]; then
    if [[ ${TEST_FAIL_TARGET_WORKER:-0} == 1 && $color == green ]]; then exit 1; fi
    printf 'true\n' > "$TEST_WORKER_STATE/metro-$color-core-worker"
    printf 'true\n' > "$TEST_WORKER_STATE/metro-$color-notification-worker"
  fi
elif [[ ${1:-} == exec && ${2:-} == metro-prod-postgres ]]; then
  printf 'test-dump\n'
fi
STUB
cat > "$test_root/bin/node" <<'STUB'
#!/usr/bin/env bash
printf 'node %s\n' "$*" >> "$TEST_COMMAND_LOG"
[[ ${TEST_FAIL_PUBLIC_SMOKE:-0} != 1 ]]
STUB
chmod +x "$test_root/bin/docker" "$test_root/bin/node"

run_case() {
  local name=$1 fail=$2 public_fail=$3 root="$test_root/$1"
  mkdir -p "$root/state" "$root/edge" "$root/backups" "$root/workers"
  printf 'blue\n' > "$root/state/active-color"
  printf 'sha-%040d\n' 0 > "$root/state/active-tag"
  printf 'on\n' > "$root/state/event-workers-enabled"
  printf 'true\n' > "$root/workers/metro-blue-core-worker"
  printf 'true\n' > "$root/workers/metro-blue-notification-worker"
  printf 'set $active_frontend http://metro-blue-frontend:80;\n' > "$root/edge/active.conf"
  # The host has Bash 3; omit only the unrelated backup-retention tail that uses mapfile.
  sed "s#/srv/metro/#$root/#g" scripts/deploy-production.sh |
    awk '/^for database in metro_core metro_validation metro_notifications; do$/ { n++; if (n == 2) exit } { print }' > "$root/deploy.sh"
  export TEST_COMMAND_LOG="$root/commands.log" TEST_WORKER_STATE="$root/workers" TEST_FAIL_TARGET_WORKER="$fail" TEST_FAIL_PUBLIC_SMOKE="$public_fail"
  export IMAGE_PREFIX=ghcr.io/test IMAGE_TAG="sha-$(printf '%040d' 2)" GITHUB_SHA="$(printf '%040d' 2)"
  export POSTGRES_PASSWORD="$(printf '%064d' 0)" CORE_DB_PASSWORD="$(printf '%064d' 0)"
  export VALIDATION_DB_PASSWORD="$(printf '%064d' 0)" NOTIFICATIONS_DB_PASSWORD="$(printf '%064d' 0)"
  export RABBITMQ_PASSWORD="$(printf '%064d' 0)" AUTH_JWT_SECRET="$(printf '%064d' 1)" SERVICE_TOKEN="$(printf '%064d' 2)"
  export EVENT_WORKERS_ENABLED=on
  if PATH="$test_root/bin:$PATH" bash "$root/deploy.sh"; then result=0; else result=$?; fi
  if [[ $fail == 0 && $public_fail == 0 ]]; then
    [[ $result == 0 && $(<"$root/state/active-color") == green ]]
    [[ ! -e $root/workers/metro-blue-core-worker && ! -e $root/workers/metro-blue-notification-worker ]] || { echo 'Old workers remained active after promotion.' >&2; exit 1; }
    [[ -e $root/workers/metro-green-core-worker && -e $root/workers/metro-green-notification-worker ]] || { echo 'Target workers did not start.' >&2; exit 1; }
    local stopped started
    stopped=$(grep -n 'docker stop .*metro-blue-core-worker' "$root/commands.log" | head -1 | cut -d: -f1)
    started=$(grep -n 'docker compose .*core-worker notification-worker' "$root/commands.log" | head -1 | cut -d: -f1)
    [[ $stopped -lt $started ]]
  else
    [[ $result != 0 && $(<"$root/state/active-color") == blue ]]
    [[ -e $root/workers/metro-blue-core-worker && -e $root/workers/metro-blue-notification-worker ]]
    [[ ! -e $root/workers/metro-green-core-worker && ! -e $root/workers/metro-green-notification-worker ]]
    grep -q 'metro-blue-frontend' "$root/edge/active.conf"
  fi
}

run_case success 0 0
run_case failed_start 1 0
run_case failed_public_smoke 0 1

run_rollback_case() {
  local name=$1 fail=$2 public_fail=$3 root="$test_root/$1"
  mkdir -p "$root/state" "$root/edge" "$root/workers"
  printf 'blue\n' > "$root/state/active-color"
  printf 'sha-%040d\n' 0 > "$root/state/active-tag"
  printf 'green\n' > "$root/state/previous-color"
  printf 'sha-%040d\n' 1 > "$root/state/previous-tag"
  printf 'on\n' > "$root/state/event-workers-enabled"
  printf 'true\n' > "$root/workers/metro-blue-core-worker"
  printf 'true\n' > "$root/workers/metro-blue-notification-worker"
  printf 'set $active_frontend http://metro-blue-frontend:80;\n' > "$root/edge/active.conf"
  sed "s#/srv/metro/#$root/#g" scripts/rollback-production.sh > "$root/rollback.sh"
  export TEST_COMMAND_LOG="$root/commands.log" TEST_WORKER_STATE="$root/workers" TEST_FAIL_TARGET_WORKER="$fail" TEST_FAIL_PUBLIC_SMOKE="$public_fail"
  export EVENT_WORKERS_ENABLED=on
  if PATH="$test_root/bin:$PATH" bash "$root/rollback.sh"; then result=0; else result=$?; fi
  if [[ $fail == 0 && $public_fail == 0 ]]; then
    [[ $result == 0 && $(<"$root/state/active-color") == green ]]
    [[ ! -e $root/workers/metro-blue-core-worker && -e $root/workers/metro-green-core-worker ]]
    [[ ! -e $root/state/previous-color ]]
    if grep -q 'docker compose .* stop' "$root/commands.log"; then
      echo 'Successful rollback stopped the warm HTTP reserve.' >&2
      exit 1
    fi
  else
    [[ $result != 0 && $(<"$root/state/active-color") == blue ]]
    [[ -e $root/workers/metro-blue-core-worker && ! -e $root/workers/metro-green-core-worker ]]
    grep -q 'metro-blue-frontend' "$root/edge/active.conf"
  fi
}

run_rollback_case rollback_success 0 0
run_rollback_case rollback_failed_start 1 0
run_rollback_case rollback_failed_public_smoke 0 1
echo 'Deploy and rollback kept one worker owner and restored it after target startup or public smoke failure.'
