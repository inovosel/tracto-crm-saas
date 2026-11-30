#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Upotreba: scripts/restore-instance.sh ID DIREKTORIJ_INSTANCE DIREKTORIJ_KOPIJE [--postgres]' >&2
  exit 2
}

[[ $# -eq 3 || ( $# -eq 4 && ${4:-} == --postgres ) ]] || usage
instance_id=$1
[[ $instance_id =~ ^[a-z0-9][a-z0-9_-]*$ ]] || usage

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source "$script_dir/backup-integrity.sh"
backup_dir=$(cd -- "$3" && pwd -P)
filename=crm.sqlite
if [[ ${4:-} == --postgres ]]; then
  filename=crm.dump
fi

archive="$backup_dir/$filename"
verify_backup_archive "$backup_dir" "$filename"

if [[ $filename == crm.dump ]]; then
  exec "$script_dir/postgres-backup.sh" restore "$instance_id" "$2" "$archive"
fi

exec "$script_dir/compose-instance.sh" "$instance_id" "$2" run --rm --no-deps -T crm sh -eu -c '
  umask 077
  file=$(mktemp)
  trap "rm -f -- \"\$file\"" EXIT
  cat > "$file"
  node db-backup.mjs restore "$file"
' < "$archive"
