#!/bin/sh
# Container entrypoint. Without LITESTREAM_BUCKET the app just starts (local Docker, hosts with a real disk).
# With it, the database is first restored from object storage, then Litestream runs the app and replicates every change.
set -e
APP="node --disable-warning=ExperimentalWarning dist/server.js"

if [ -z "$LITESTREAM_BUCKET" ]; then
  exec $APP
fi

# Restore only when there is no local database yet, and only if a backup exists (the first deploy has none).
# A failed restore must not start an empty database that would then replicate over the backup, so retry, then give up.
tries=0
until litestream restore -if-db-not-exists -if-replica-exists "$DB_PATH"; do
  tries=$((tries + 1))
  if [ "$tries" -ge 5 ]; then
    echo "litestream restore failed $tries times; not starting with an empty database" >&2
    exit 1
  fi
  sleep 3
done

# Litestream starts the app, forwards signals to it, and copies the last changes out before exiting.
exec litestream replicate -exec "$APP"
