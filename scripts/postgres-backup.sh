#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 4 || ( $1 != create && $1 != restore ) ]]; then
  echo 'Upotreba: scripts/postgres-backup.sh create|restore ID DIREKTORIJ_INSTANCE ARHIVA' >&2
  exit 2
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
compose=("$script_dir/compose-instance.sh" "$2" "$3" --postgres)
archive=$4

if [[ $1 == create ]]; then
  if [[ -e "$archive" || -L "$archive" ]]; then
    echo 'Arhiva već postoji. Odaberi novo ime.' >&2
    exit 2
  fi
  umask 077
  partial=$(mktemp "$(dirname -- "$archive")/.tracto-pg-dump.XXXXXX")
  trap 'rm -f -- "$partial"' EXIT
  "${compose[@]}" exec -T postgres sh -eu -c '
    export PGPASSWORD="$TRACTO_DB_PASSWORD"
    exec pg_dump -w -h 127.0.0.1 -U tracto_app -d "$POSTGRES_DB" --format=custom \
      --schema=tracto --exclude-table-data=tracto.sessions --no-privileges
  ' > "$partial"
  # Publish the completed archive without overwriting an existing file.
  ln -- "$partial" "$archive"
  printf '%s\n' "$archive"
else
  if [[ ! -f "$archive" || ! -r "$archive" || ! -s "$archive" ]]; then
    echo 'Odaberi postojeću čitljivu PostgreSQL kopiju.' >&2
    exit 2
  fi
  "${compose[@]}" exec -T postgres sh -eu -c '
    export PGPASSWORD="$TRACTO_DB_PASSWORD"
    empty=$(psql -XAtw -v ON_ERROR_STOP=1 -h 127.0.0.1 -U tracto_app -d "$POSTGRES_DB" \
      -c "SELECT to_regnamespace(\$\$tracto\$\$) IS NULL")
    if [ "$empty" != t ]; then
      echo "Odredište već ima CRM shemu. Odaberi praznu instancu." >&2
      exit 2
    fi
    exec pg_restore -w -h 127.0.0.1 -U tracto_app -d "$POSTGRES_DB" \
      --single-transaction --no-owner --no-privileges
  ' < "$archive"
fi
