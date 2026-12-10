#!/usr/bin/env bash
set -euo pipefail

test_root=$(mktemp -d)
trap 'rm -rf "$test_root"' EXIT
mkdir -p "$test_root/state" "$test_root/edge" "$test_root/bin"
printf 'blue\n' > "$test_root/state/active-color"
printf 'sha-%040d\n' 0 > "$test_root/state/active-tag"
printf 'green\n' > "$test_root/state/previous-color"
printf 'sha-%040d\n' 1 > "$test_root/state/previous-tag"
printf 'set $active_frontend http://metro-blue-frontend:80;\n' > "$test_root/edge/active.conf"

# Run the real rollback script with only the state root redirected to a disposable directory.
sed "s#/srv/metro/#$test_root/#g" scripts/rollback-production.sh > "$test_root/rollback.sh"
cat > "$test_root/bin/docker" <<'STUB'
#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "$TEST_COMMAND_LOG"
STUB
cat > "$test_root/bin/node" <<'STUB'
#!/usr/bin/env bash
printf 'node %s\n' "$*" >> "$TEST_COMMAND_LOG"
exit 1
STUB
chmod +x "$test_root/bin/docker" "$test_root/bin/node"
export TEST_COMMAND_LOG="$test_root/commands.log"

if PATH="$test_root/bin:$PATH" bash "$test_root/rollback.sh"; then
  echo 'Expected the simulated public smoke to fail.' >&2
  exit 1
fi

if grep -q 'docker compose .* stop' "$TEST_COMMAND_LOG"; then
  echo 'A failed rollback stopped the reserve color.' >&2
  exit 1
fi
grep -q 'metro-blue-frontend' "$test_root/edge/active.conf"
[[ $(<"$test_root/state/active-color") == blue ]]
[[ -s $test_root/state/previous-color ]]
echo 'Failed rollback kept the reserve color running and restored the active route.'
