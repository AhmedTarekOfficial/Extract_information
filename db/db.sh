#!/usr/bin/env bash
# SQLite through Docker — no server needed: the database is a file mounted
# into the container. Host path: ./db/voltspec.db
#
#   ./db/db.sh init    # create tables from schema.sql
#   ./db/db.sh shell   # open an interactive sqlite3 prompt
#   ./db/db.sh tables  # list tables
#   ./db/db.sh sql "SELECT ..."  # run any query
set -euo pipefail

DB_DIR="$(cd "$(dirname "$0")" && pwd)"
DB_FILE="voltspec.db"
IMAGE="alpine:3.20"

# Prefer plain docker; fall back to `sg docker` when the session predates the
# group membership change; last resort: sudo (asks for a password).
if docker info >/dev/null 2>&1; then
  DOCKER="docker"
elif sg docker -c "docker info" >/dev/null 2>&1; then
  DOCKER="sg docker -c docker"
else
  DOCKER="sudo docker"
fi

run_sqlite() {
  $DOCKER run --rm -i \
    -v "$DB_DIR:/data" -w /data \
    "$IMAGE" sh -c "apk add --no-cache sqlite >/dev/null 2>&1; sqlite3 $DB_FILE"
}

case "${1:-}" in
  init)
    $DOCKER run --rm -v "$DB_DIR:/data" -w /data "$IMAGE" \
      sh -c "apk add --no-cache sqlite >/dev/null 2>&1; sqlite3 $DB_FILE < schema.sql"
    echo "✔ Database ready: $DB_DIR/$DB_FILE"
    ;;
  shell)
    run_sqlite
    ;;
  tables)
    echo ".tables" | run_sqlite
    ;;
  sql)
    echo "$2" | run_sqlite
    ;;
  *)
    echo "Usage: ./db/db.sh {init|shell|tables|sql \"<query>\"}"
    exit 1
    ;;
esac
