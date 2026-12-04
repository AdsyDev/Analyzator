#!/usr/bin/env bash
# Rulează migrațiile și testele pgTAP pe un Postgres local simplu, fără Supabase CLI și fără Docker.
# NU înlocuiește `npm run test:security` (reset Supabase, atacuri prin API și pe Edge Functions): e o verificare rapidă
# a migrațiilor și a testelor din supabase/tests/database acolo unde Supabase CLI nu poate rula.
#
# Cerințe: Postgres 15+ cu extensia pgtap (Debian/Ubuntu: postgresql-16-pgtap) și un rol cu drept de superuser.
# Conexiunea se ia din variabilele standard (PGHOST, PGPORT, PGUSER, PGPASSWORD). Baza `analyzator_test_local` e ștearsă
# și recreată la fiecare rulare. Folosire: scripts/test-db-local.sh [fișiere .test.sql]
#
# Ordinea textelor: Postgres-ul local sortează de obicei pe octeți (C), iar cel din `npm run test:security` după limbă, deci
# „BB în lucru” stă după „BB pe ciornă” local și înaintea lui în gate. Un test care ordonează după un text fără `collate "C"`
# trece într-un loc și pică în celălalt. `DB_LOCAL_ICU_LOCALE=en-US scripts/test-db-local.sh` rulează cu ordinea după limbă.
set -uo pipefail
cd "$(dirname "$0")/.."
DB="${DB_LOCAL_NAME:-analyzator_test_local}"
case "$DB" in *test*) ;; *) echo "Refuz: numele bazei ($DB) trebuie să conțină «test»."; exit 1;; esac
case "${PGHOST:-/var/run/postgresql}" in /*|localhost|127.0.0.1|::1) ;; *) echo "Refuz: PGHOST nu e local (${PGHOST})."; exit 1;; esac

sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
create="create database $DB"
if [ -n "${DB_LOCAL_ICU_LOCALE:-}" ]; then
  case "$DB_LOCAL_ICU_LOCALE" in *[!A-Za-z0-9-]*) echo "Refuz: DB_LOCAL_ICU_LOCALE ($DB_LOCAL_ICU_LOCALE) nu e un cod de limbă."; exit 1;; esac
  create="create database $DB template template0 locale_provider icu icu_locale '$DB_LOCAL_ICU_LOCALE'"
fi
sql -d postgres -c "drop database if exists $DB" -c "$create" >/dev/null || exit 1
sql -d "$DB" -v DBNAME="$DB" -f scripts/db-local/supabase-shim.sql >/dev/null 2>&1 || { echo "Stratul local Supabase nu s-a aplicat."; sql -d "$DB" -v DBNAME="$DB" -f scripts/db-local/supabase-shim.sql 2>&1 | grep ERROR | head -n 5; exit 1; }

n=0
for m in supabase/migrations/*.sql; do
  err=$(sql -d "$DB" -f "$m" 2>&1 >/dev/null) || { echo "MIGRAȚIE EȘUATĂ: $m"; echo "$err" | grep -v NOTICE | head -n 8; exit 1; }
  n=$((n + 1))
done
err=$(sql -d "$DB" -f supabase/tests/seed/seed.sql 2>&1 >/dev/null) || { echo "SEED EȘUAT"; echo "$err" | head -n 8; exit 1; }
echo "Migrații aplicate: $n. Seed de test încărcat."

tests=("$@"); [ ${#tests[@]} -eq 0 ] && tests=(supabase/tests/database/*.test.sql)
pass=0; fail=0
for t in "${tests[@]}"; do
  out=$(psql -X -q -t -A -d "$DB" -f "$t" 2>&1)
  if echo "$out" | grep -qE "^not ok|ERROR:|# Looks like"; then
    fail=$((fail + 1)); echo "PICAT  $(basename "$t")"; echo "$out" | grep -E "^not ok|ERROR:|# Looks like|^#   " | head -n 12
  elif ! echo "$out" | grep -q "^ok "; then
    fail=$((fail + 1)); echo "PICAT  $(basename "$t") (niciun test rulat)"
  else
    pass=$((pass + 1))
  fi
done
echo "pgTAP: $pass fișiere trecute, $fail picate."
[ "$fail" -eq 0 ]
