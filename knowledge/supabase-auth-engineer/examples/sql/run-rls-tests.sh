#!/usr/bin/env bash
# Runs the profiles migration draft + tests in a fresh database on a local Postgres 16.
# Usage: PGHOST=<socket dir or host> PGPORT=<port> PGUSER=postgres ./run-rls-tests.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
MIGRATION="$REPO/supabase/migrations-draft/20261213120000_profiles_and_roles.sql"
DB="manna_rls_test_$$"
ROLES="anon authenticated service_role supabase_auth_admin supabase_admin"
# Use a THROWAWAY cluster: the shim creates cluster-wide roles with Supabase's names and drops them afterwards.
cleanup() { dropdb --if-exists "$DB"; for r in $ROLES; do psql -qXd postgres -c "drop role if exists $r" >/dev/null 2>&1 || true; done; }
cleanup
createdb "$DB"
trap cleanup EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$HERE/supabase-shim.sql"
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$MIGRATION"
psql -X -q -v ON_ERROR_STOP=1 -v migration="$MIGRATION" -d "$DB" -f "$HERE/profiles-rls.test.sql"
echo "ALL RLS TESTS PASSED"
