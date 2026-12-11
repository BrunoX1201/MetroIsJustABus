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
elif [[ ${1:-} == compose && " $* " == *' run --rm --no-deps core-api node backend/core-api/dist/seed-network.js ' ]]; then
  [[ ${TEST_FAIL_SEED:-0} != 1 ]]
elif [[ ${1:-} == compose && ${TEST_DEV_CORE_COMMAND_FILE:-} && " $* " == *' up -d --no-build --wait '* ]]; then
  printf 'development core %s seed=%s\n' "$IMAGE_TAG" "${CORE_NETWORK_SEED:-on}" >> "$TEST_COMMAND_LOG"
  CORE_NETWORK_SEED="${CORE_NETWORK_SEED:-on}" sh -ec "$(<"$TEST_DEV_CORE_COMMAND_FILE")"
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
elif [[ ${1:-} == exec && ${2:-} == metro-prod-edge ]]; then
  printf 'proxy %s\n' "$(<"$TEST_EDGE_CONFIG")" >> "$TEST_COMMAND_LOG"
fi
STUB
cat > "$test_root/bin/node" <<'STUB'
#!/usr/bin/env bash
printf 'node %s\n' "$*" >> "$TEST_COMMAND_LOG"
case ${1:-} in
  backend/core-api/dist/migrate.js)
    [[ ${TEST_FAIL_DEV_MIGRATION:-0} != 1 || $IMAGE_TAG != "$TEST_DEV_TARGET_TAG" ]] ;;
  backend/core-api/dist/seed-network.js)
    [[ ${TEST_FAIL_SEED:-0} != 1 && $IMAGE_TAG == "$TEST_DEV_TARGET_TAG" ]] ;;
  scripts/smoke.mjs)
    [[ ${TEST_FAIL_PUBLIC_SMOKE:-0} != 1 ]] ;;
  scripts/monitoring-targets.mjs)
    [[ ${TEST_FAIL_MONITORING_COLOR:-none} != "${2:-}" ]] ;;
esac
STUB
chmod +x "$test_root/bin/docker" "$test_root/bin/node"

run_case() {
  local name=$1 fail=$2 public_fail=$3 seed_fail=${4:-0} monitor_fail_color=${5:-none} root="$test_root/$1" result
  mkdir -p "$root/state" "$root/edge" "$root/backups" "$root/workers"
  printf 'blue\n' > "$root/state/active-color"
  printf 'sha-%040d\n' 0 > "$root/state/active-tag"
  printf '%040d\n' 0 > "$root/state/installed-commit"
  printf 'on\n' > "$root/state/event-workers-enabled"
  printf 'true\n' > "$root/workers/metro-blue-core-worker"
  printf 'true\n' > "$root/workers/metro-blue-notification-worker"
  printf 'set $active_frontend http://metro-blue-frontend:80;\n' > "$root/edge/active.conf"
  # The host has Bash 3; omit only the unrelated backup-retention tail that uses mapfile.
  sed "s#/srv/metro/#$root/#g" scripts/deploy-production.sh |
    awk '/^for database in metro_core metro_validation metro_notifications; do$/ { n++; if (n == 2) exit } { print }' > "$root/deploy.sh"
  export TEST_COMMAND_LOG="$root/commands.log" TEST_WORKER_STATE="$root/workers" TEST_FAIL_TARGET_WORKER="$fail" TEST_FAIL_PUBLIC_SMOKE="$public_fail"
  export TEST_FAIL_SEED="$seed_fail" TEST_FAIL_MONITORING_COLOR="$monitor_fail_color" TEST_EDGE_CONFIG="$root/edge/active.conf"
  export IMAGE_PREFIX=ghcr.io/test IMAGE_TAG="sha-$(printf '%040d' 2)" GITHUB_SHA="$(printf '%040d' 2)"
  export POSTGRES_PASSWORD="$(printf '%064d' 0)" CORE_DB_PASSWORD="$(printf '%064d' 0)"
  export VALIDATION_DB_PASSWORD="$(printf '%064d' 0)" NOTIFICATIONS_DB_PASSWORD="$(printf '%064d' 0)"
  export RABBITMQ_PASSWORD="$(printf '%064d' 0)" AUTH_JWT_SECRET="$(printf '%064d' 1)" SERVICE_TOKEN="$(printf '%064d' 2)"
  export EVENT_WORKERS_ENABLED=on STAFF_EMAIL=staff@example.com STAFF_PASSWORD=test-only-password
  if PATH="$test_root/bin:$PATH" bash "$root/deploy.sh"; then result=0; else result=$?; fi

  local migration notifications_migration seed started
  migration=$(command_line 'run --rm --no-deps core-api node backend/core-api/dist/migrate.js' "$root/commands.log")
  notifications_migration=$(command_line 'run --rm --no-deps notification-service node backend/notification-service/dist/migrate.js' "$root/commands.log")
  seed=$(command_line 'run --rm --no-deps core-api node backend/core-api/dist/seed-network.js' "$root/commands.log")
  [[ $migration -lt $notifications_migration && $notifications_migration -lt $seed ]]

  if [[ $seed_fail == 1 ]]; then
    [[ $result != 0 && $(<"$root/state/active-color") == blue ]]
    [[ $(<"$root/state/active-tag") == "sha-$(printf '%040d' 0)" ]]
    [[ $(<"$root/state/installed-commit") == "$(printf '%040d' 0)" ]]
    [[ $(<"$root/state/event-workers-enabled") == on && ! -e $root/state/handoff-in-progress ]]
    [[ -e $root/workers/metro-blue-core-worker && -e $root/workers/metro-blue-notification-worker ]]
    [[ ! -e $root/workers/metro-green-core-worker && ! -e $root/workers/metro-green-notification-worker ]]
    grep -q 'failed-before-switch$' "$root/state/deployments.log"
    grep -Fq 'proxy set $active_frontend http://metro-blue-frontend:80;' "$root/commands.log"
    assert_no_command ' up -d --no-build --wait' "$root/commands.log"
    assert_no_command 'docker stop ' "$root/commands.log"
    assert_no_command 'metro-green-core-api node' "$root/commands.log"
    assert_no_command 'proxy set $active_frontend http://metro-green-frontend:80;' "$root/commands.log"
    return
  fi

  local staff
  started=$(command_line ' -f deploy/prod/app.compose.yaml up -d --no-build --wait' "$root/commands.log")
  staff=$(command_line 'run --rm --no-deps -e STAFF_EMAIL -e STAFF_PASSWORD core-api node backend/core-api/dist/scripts/create-staff.js' "$root/commands.log")
  [[ $seed -lt $staff && $staff -lt $started ]]
  assert_no_command 'test-only-password' "$root/commands.log"
  if [[ $fail == 0 && $public_fail == 0 ]]; then
    [[ $result == 0 && $(<"$root/state/active-color") == green ]]
    [[ $(<"$root/state/active-tag") == "$IMAGE_TAG" ]]
    [[ $(<"$root/state/installed-commit") == "$GITHUB_SHA" ]]
    [[ $(<"$root/state/previous-color") == blue ]]
    [[ $(<"$root/state/previous-tag") == "sha-$(printf '%040d' 0)" ]]
    [[ ! -e $root/workers/metro-blue-core-worker && ! -e $root/workers/metro-blue-notification-worker ]] || { echo 'Old workers remained active after promotion.' >&2; exit 1; }
    [[ -e $root/workers/metro-green-core-worker && -e $root/workers/metro-green-notification-worker ]] || { echo 'Target workers did not start.' >&2; exit 1; }
    local stopped workers_started promoted
    stopped=$(command_line 'docker stop -t 30 metro-blue-core-worker' "$root/commands.log")
    workers_started=$(command_line 'up -d --no-build --no-deps --wait core-worker notification-worker' "$root/commands.log")
    promoted=$(command_line 'proxy set $active_frontend http://metro-green-frontend:80;' "$root/commands.log")
    [[ $started -lt $stopped && $stopped -lt $workers_started && $workers_started -lt $promoted ]]
  else
    [[ $result != 0 && $(<"$root/state/active-color") == blue ]]
    [[ -e $root/workers/metro-blue-core-worker && -e $root/workers/metro-blue-notification-worker ]]
    [[ ! -e $root/workers/metro-green-core-worker && ! -e $root/workers/metro-green-notification-worker ]]
    grep -q 'metro-blue-frontend' "$root/edge/active.conf"
  fi
}

command_line() {
  local matches
  if ! matches=$(grep -nF -- "$1" "$2") || [[ $matches == *$'\n'* ]]; then
    echo "Expected exactly one occurrence of '$1' in $2" >&2
    return 1
  fi
  printf '%s\n' "${matches%%:*}"
}

assert_no_command() {
  if grep -Fq -- "$1" "$2"; then
    echo "Unexpected command '$1' in $2" >&2
    return 1
  fi
}

run_case success 0 0
run_case monitoring_failed_before_switch 0 0 0 blue
run_case monitoring_failed_after_switch 0 0 0 green
run_case failed_start 1 0
run_case failed_public_smoke 0 1
run_case failed_seed 0 0 1

run_rollback_case() {
  local name=$1 fail=$2 public_fail=$3 monitor_fail_color=${4:-none} root="$test_root/$1" result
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
  export TEST_EDGE_CONFIG="$root/edge/active.conf" TEST_FAIL_MONITORING_COLOR="$monitor_fail_color"
  export EVENT_WORKERS_ENABLED=on
  if PATH="$test_root/bin:$PATH" bash "$root/rollback.sh"; then result=0; else result=$?; fi
  assert_no_command 'seed-network.js' "$root/commands.log"
  if [[ $fail == 0 && $public_fail == 0 ]]; then
    [[ $result == 0 && $(<"$root/state/active-color") == green ]]
    [[ $(<"$root/state/active-tag") == "sha-$(printf '%040d' 1)" ]]
    [[ $(<"$root/state/installed-commit") == "$(printf '%040d' 1)" ]]
    [[ ! -e $root/state/previous-tag ]]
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
run_rollback_case rollback_monitoring_failure 0 0 green
run_rollback_case rollback_failed_start 1 0
run_rollback_case rollback_failed_public_smoke 0 1

# Run the Core command from the Compose file with the same simulated Node used by the deploy tests.
export TEST_DEV_CORE_COMMAND_FILE="$test_root/development-core-command.sh"
awk '
  /^  core-api:$/ { core = 1; next }
  core && /^    command:$/ { command = 1; next }
  command && /^      - \|$/ { script = 1; next }
  script && /^        / { line = substr($0, 9); gsub(/\$\$/, "$", line); print line; next }
  script { exit }
' compose.yaml > "$TEST_DEV_CORE_COMMAND_FILE"
if [[ ! -s $TEST_DEV_CORE_COMMAND_FILE ]]; then
  echo 'Missing Core development command with migration and seed steps.' >&2
  exit 1
fi

run_development_case() {
  local name=$1 seed_fail=$2 migration_fail=$3 staff_email=${4:-} root="$test_root/$1" result
  local target_tag previous_tag migration seed start smoke
  target_tag="sha-$(printf '%040d' 2)"
  previous_tag="sha-$(printf '%040d' 1)"
  mkdir -p "$root/state/metroisjustabus"
  printf '%s\n' "$previous_tag" > "$root/state/metroisjustabus/development-image-tag"

  if PATH="$test_root/bin:$PATH" XDG_STATE_HOME="$root/state" TEST_COMMAND_LOG="$root/commands.log" STAFF_EMAIL="$staff_email" \
      TEST_DEV_TARGET_TAG="$target_tag" TEST_FAIL_SEED="$seed_fail" TEST_FAIL_DEV_MIGRATION="$migration_fail" \
      TEST_FAIL_PUBLIC_SMOKE=0 IMAGE_TAG="$target_tag" bash scripts/deploy-development.sh; then
    result=0
  else
    result=$?
  fi

  if [[ $seed_fail == 0 && $migration_fail == 0 ]]; then
    [[ $result == 0 && $(<"$root/state/metroisjustabus/development-image-tag") == "$target_tag" ]]
    migration=$(command_line 'node backend/core-api/dist/migrate.js' "$root/commands.log")
    seed=$(command_line 'node backend/core-api/dist/seed-network.js' "$root/commands.log")
    start=$(command_line 'node backend/core-api/dist/index.js' "$root/commands.log")
    smoke=$(command_line 'node scripts/smoke.mjs' "$root/commands.log")
    [[ $migration -lt $seed && $seed -lt $start && $start -lt $smoke ]]
    if [[ $staff_email ]]; then
      local staff
      staff=$(command_line 'exec -T -e STAFF_EMAIL -e STAFF_PASSWORD core-api node backend/core-api/dist/scripts/create-staff.js' "$root/commands.log")
      [[ $start -lt $staff && $staff -lt $smoke ]]
    else
      assert_no_command 'create-staff.js' "$root/commands.log"
    fi
    assert_no_command "development core $previous_tag" "$root/commands.log"
  else
    [[ $result != 0 && $(<"$root/state/metroisjustabus/development-image-tag") == "$previous_tag" ]]
    local restore_line service_line
    restore_line=$(command_line "development core $previous_tag seed=off" "$root/commands.log")
    service_line=$(command_line 'node backend/core-api/dist/index.js' "$root/commands.log")
    smoke=$(command_line 'node scripts/smoke.mjs' "$root/commands.log")
    [[ $restore_line -lt $service_line && $service_line -lt $smoke ]]
    local target_commands="$root/target-commands.log"
    head -n "$((restore_line - 1))" "$root/commands.log" > "$target_commands"
    migration=$(command_line 'node backend/core-api/dist/migrate.js' "$target_commands")
    if [[ $migration_fail == 1 ]]; then
      assert_no_command 'node backend/core-api/dist/seed-network.js' "$root/commands.log"
    else
      seed=$(command_line 'node backend/core-api/dist/seed-network.js' "$root/commands.log")
      [[ $migration -lt $seed && $seed -lt $restore_line ]]
    fi
  fi
}

run_development_case development_success 0 0
run_development_case development_success_with_staff 0 0 staff@example.com
run_development_case development_failed_seed 1 0
run_development_case development_failed_migration 0 1
echo 'Production and development seed order, worker handoff, rollback and recovery verified.'
