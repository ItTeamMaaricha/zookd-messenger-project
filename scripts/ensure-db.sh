#!/usr/bin/env bash
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if ! pg_isready -h localhost -p 5433 > /dev/null 2>&1; then
  echo "🐘 Starting local PostgreSQL on port 5433..."
  if [ ! -d "$REPO_ROOT/infrastructure/postgres/data" ]; then
    mkdir -p "$REPO_ROOT/infrastructure/postgres/data"
    initdb -D "$REPO_ROOT/infrastructure/postgres/data" -U messenger --auth=trust > /dev/null 2>&1
  fi
  if [ -f "$REPO_ROOT/infrastructure/postgres/data/postmaster.pid" ]; then
    PG_PID="$(head -n 1 "$REPO_ROOT/infrastructure/postgres/data/postmaster.pid" 2>/dev/null || true)"
    if [ -z "$PG_PID" ] || ! kill -0 "$PG_PID" 2>/dev/null; then
      rm -f "$REPO_ROOT/infrastructure/postgres/data/postmaster.pid"
    fi
  fi
  pg_ctl -D "$REPO_ROOT/infrastructure/postgres/data" -l "$REPO_ROOT/infrastructure/postgres/logfile" -o "-p 5433 -k /tmp" start || true
  sleep 1
  createdb -h localhost -p 5433 -U messenger messenger_db 2>/dev/null || true
fi
