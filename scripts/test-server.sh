#!/usr/bin/env bash
# Recreates the test database, seeds an admin and starts the production build for the tests.
set -euo pipefail
: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable database whose name ends in _test}"
[[ "$TEST_DATABASE_URL" =~ _test($|\?) ]] || { echo "Refusing: database name must end in _test"; exit 1; }
export DATABASE_URL="$TEST_DATABASE_URL" ADMIN_EMAIL=owner@test.local ADMIN_PASSWORD=test-password-123 OTP_DEV_MODE=true APP_ENV=test SEED_DEMO=false
psql -q -v ON_ERROR_STOP=1 "$DATABASE_URL" -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
if [ "${USE_PRISMA_MIGRATE:-}" = true ]; then node scripts/migrate.mjs
else for f in prisma/migrations/*/migration.sql; do psql -q -v ON_ERROR_STOP=1 "$DATABASE_URL" -f "$f"; done; fi
exec npx next start -p "${PORT:-3100}"
