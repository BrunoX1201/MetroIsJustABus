#!/usr/bin/env bash
set -euo pipefail

: "${TEST_DATABASE_URL:?TEST_DATABASE_URL must point to a disposable PostgreSQL instance}"

for ((iteration = 1; iteration <= 20; iteration++)); do
  if ! result="$(node --import tsx --conditions=development --test --test-reporter=tap \
    --test-name-pattern='AC-08a|AC-08b|AC-09' \
    backend/core-api/test/integration/ticket-validation.acceptance.test.ts 2>&1)"; then
    printf 'VAL-06 iteration %d/20 failed:\n%s\n' "$iteration" "$result" >&2
    exit 1
  fi
  if ! grep -Fxq '# pass 3' <<< "$result" || ! grep -Fxq '# fail 0' <<< "$result"; then
    printf 'VAL-06 iteration %d/20 did not execute all three ACs:\n%s\n' "$iteration" "$result" >&2
    exit 1
  fi
  printf 'VAL-06 iteration %d/20: AC-08a, AC-08b and AC-09 passed\n' "$iteration"
done
