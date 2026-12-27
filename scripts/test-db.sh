#!/usr/bin/env bash
# Testa regra de fidelidade, travas e segurança do banco. Nada fica gravado (ROLLBACK no fim).
#   DATABASE_URL=postgres://... npm run test:db
# Use um banco de teste (Postgres local, ou um projeto Supabase descartável).
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?Defina DATABASE_URL (ex.: postgres://postgres@localhost:5432/teste)}"
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)

if [ "$("${PSQL[@]}" -Atc "select to_regclass('auth.users') is not null")" != "t" ]; then
  echo "• Postgres sem Supabase: criando o schema auth de mentira"
  "${PSQL[@]}" -f supabase/tests/auth_stub.sql >/dev/null
fi
if [ "$("${PSQL[@]}" -Atc "select to_regclass('public.stays') is not null")" != "t" ]; then
  echo "• Aplicando supabase/schema.sql"
  "${PSQL[@]}" -f supabase/schema.sql 2>&1 | grep -v NOTICE || true
fi
if [ "$("${PSQL[@]}" -Atc "select to_regclass('public.petlove_bookings') is not null")" != "t" ]; then
  echo "• Aplicando supabase/migrations/2026-12-27_financeiro.sql"
  "${PSQL[@]}" -f supabase/migrations/2026-12-27_financeiro.sql 2>&1 | grep -v NOTICE || true
fi
if [ "$("${PSQL[@]}" -Atc "select to_regclass('public.payments') is not null")" != "t" ]; then
  echo "• Aplicando supabase/migrations/2026-12-27_pagamentos.sql"
  "${PSQL[@]}" -f supabase/migrations/2026-12-27_pagamentos.sql 2>&1 | grep -v NOTICE || true
fi
"${PSQL[@]}" -f supabase/tests/rules.test.sql
