#!/usr/bin/env bash
# Sourced by production deploy and rollback after state_dir and app_compose are defined.

workers_enabled=${EVENT_WORKERS_ENABLED:-off}
if [[ $workers_enabled != on && $workers_enabled != off ]]; then
  echo 'EVENT_WORKERS_ENABLED must be on or off.' >&2
  exit 1
fi

lock_production_state() {
  if ! mkdir "$state_dir/operation.lock"; then
    echo 'Another production operation or an unresolved crash holds the state lock.' >&2
    exit 1
  fi
  trap 'rmdir "$state_dir/operation.lock"' EXIT
}

worker_running() {
  local name=$1
  [[ $(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null || true) == true ]]
}

any_worker_running() {
  local color=$1
  worker_running "metro-$color-core-worker" || worker_running "metro-$color-notification-worker"
}

both_workers_running() {
  local color=$1
  worker_running "metro-$color-core-worker" && worker_running "metro-$color-notification-worker"
}

stop_worker_color() {
  local color=$1 name
  for name in "metro-$color-core-worker" "metro-$color-notification-worker"; do
    docker stop -t 30 "$name" >/dev/null 2>&1 || true
  done
  if any_worker_running "$color"; then
    echo "Workers of $color did not drain and stop." >&2
    return 1
  fi
}

start_worker_color() {
  local color=$1 tag=$2
  app_compose "$color" "$tag" --profile workers up -d --no-build --no-deps --wait core-worker notification-worker || return 1
  if ! both_workers_running "$color"; then
    echo "Workers of $color are not both running." >&2
    return 1
  fi
}

prepare_worker_handoff() {
  local owner=$1 target=$2 owner_tag=$3
  previous_workers_on=false
  if [[ -e $state_dir/handoff-in-progress ]]; then
    stop_worker_color blue || true
    stop_worker_color green || true
    echo 'Unresolved worker handoff: reconcile containers and state before retrying.' >&2
    return 1
  fi
  if [[ -s $state_dir/event-workers-enabled && $(<"$state_dir/event-workers-enabled") == on ]]; then
    previous_workers_on=true
  fi
  if [[ $workers_enabled == off ]]; then
    if [[ $previous_workers_on == true ]] || any_worker_running blue || any_worker_running green; then
      stop_worker_color blue || true
      stop_worker_color green || true
      echo 'Event workers were enabled or are running; refusing to disable them implicitly.' >&2
      return 1
    fi
    return 0
  fi
  if any_worker_running "$target"; then
    stop_worker_color "$target" || true
    echo "Unexpected workers in target color $target; refusing a second owner." >&2
    return 1
  fi
  if [[ $previous_workers_on == true ]]; then
    if [[ -z $owner_tag ]] || ! both_workers_running "$owner"; then
      stop_worker_color "$owner" || true
      echo 'Active worker ownership is uncertain; refusing to switch.' >&2
      return 1
    fi
  elif any_worker_running "$owner"; then
    stop_worker_color "$owner" || true
    echo 'Workers are running without an enabled state; refusing to switch.' >&2
    return 1
  fi
}

restore_worker_owner() {
  local owner=$1 owner_tag=$2 target=$3
  stop_worker_color "$target" || return 1
  if [[ $previous_workers_on == true ]]; then
    start_worker_color "$owner" "$owner_tag" || return 1
  fi
  rm -f "$state_dir/handoff-in-progress"
}

handoff_worker_owner() {
  local owner=$1 owner_tag=$2 target=$3 target_tag=$4
  [[ $workers_enabled == on ]] || return 0
  printf '%s -> %s\n' "$owner" "$target" > "$state_dir/handoff-in-progress"
  if [[ $previous_workers_on == true ]] && ! stop_worker_color "$owner"; then
    restore_worker_owner "$owner" "$owner_tag" "$target" || true
    return 1
  fi
  if ! start_worker_color "$target" "$target_tag"; then
    restore_worker_owner "$owner" "$owner_tag" "$target" || true
    return 1
  fi
}

complete_worker_handoff() {
  printf '%s\n' "$workers_enabled" > "$state_dir/event-workers-enabled"
  rm -f "$state_dir/handoff-in-progress"
}
