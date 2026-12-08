#!/usr/bin/env bash
set -euo pipefail

for value in "$CORE_DB_PASSWORD" "$VALIDATION_DB_PASSWORD" "$NOTIFICATIONS_DB_PASSWORD"; do
  if [[ ! $value =~ ^[0-9a-f]{64}$ ]]; then
    echo 'Database passwords must be 64 lowercase hex characters.' >&2
    exit 1
  fi
done

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v core_password="$CORE_DB_PASSWORD" \
  -v validation_password="$VALIDATION_DB_PASSWORD" \
  -v notifications_password="$NOTIFICATIONS_DB_PASSWORD" <<'SQL'
CREATE ROLE metro_core LOGIN PASSWORD :'core_password';
CREATE DATABASE metro_core OWNER metro_core;
CREATE ROLE metro_validation LOGIN PASSWORD :'validation_password';
CREATE DATABASE metro_validation OWNER metro_validation;
CREATE ROLE metro_notifications LOGIN PASSWORD :'notifications_password';
CREATE DATABASE metro_notifications OWNER metro_notifications;
SQL
