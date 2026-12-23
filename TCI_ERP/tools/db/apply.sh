#!/usr/bin/env bash
# tools/db/apply.sh — apply the PENDING migrations to a Supabase project and
# record each one in its ledger (supabase_migrations.schema_migrations).
#
#   DB_URL=postgresql://… tools/db/apply.sh <project-ref>
#
# For the DEMO project (.github/workflows/demo-db.yml). Safe to run again: a
# migration already in the ledger is skipped, and a file and its ledger row are
# one transaction, so a failure leaves neither. It refuses to run unless DB_URL
# names <project-ref>, and always refuses the canonical project: production is
# migrated deliberately, by hand (CLAUDE.md «Infrastructure»).
set -euo pipefail

CANONICAL=reunqrpeumokqgarknge
ref="${1:?usage: DB_URL=… apply.sh <project-ref>}"
: "${DB_URL:?DB_URL is not set}"

if [ "$ref" = "$CANONICAL" ] || [[ "$DB_URL" == *"$CANONICAL"* ]]; then
  echo "apply.sh: refusing the canonical (production) project" >&2; exit 1
fi
if [[ "$DB_URL" != *"$ref"* ]]; then
  echo "apply.sh: DB_URL does not belong to project $ref" >&2; exit 1
fi

LC_COLLATE=C
export PGCLIENTENCODING=UTF8 PGOPTIONS='-c client_min_messages=warning'
app="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
sql() { psql -X -q -d "$DB_URL" -v ON_ERROR_STOP=1 "$@"; }

sql -c 'create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations
    (version text not null primary key, statements text[], name text);' > /dev/null

done_list=$(sql -At -c 'select name from supabase_migrations.schema_migrations')
applied=0 skipped=0
for f in "$app"/supabase/migrations/*.sql; do
  name=$(basename "$f" .sql)
  if grep -qxF -- "$name" <<< "$done_list"; then skipped=$((skipped + 1)); continue; fi
  if ! out=$(sql --single-transaction -v mig="$name" -v ver="${name%%_*}" -f "$f" \
      -f - 2>&1 <<< "insert into supabase_migrations.schema_migrations (version, name) values (:'ver', :'mig');"); then
    echo "FAILED  $name" >&2; printf '%s\n' "$out" | tail -20 >&2; exit 1
  fi
  echo "applied $name"; applied=$((applied + 1))
done
echo "migrations: $applied applied, $skipped already there"
