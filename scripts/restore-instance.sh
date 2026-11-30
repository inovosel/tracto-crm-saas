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
backup_dir=$(cd -- "$3" && pwd -P)
filename=crm.sqlite
if [[ ${4:-} == --postgres ]]; then
  filename=crm.dump
fi

archive="$backup_dir/$filename"
manifest="$backup_dir/SHA256SUMS"
if [[ ! -f "$archive" || ! -r "$archive" || ! -s "$archive" ||
      ! -f "$manifest" || ! -r "$manifest" ]]; then
  echo 'Odaberi direktorij s čitljivom kopijom odgovarajuće baze i datotekom SHA256SUMS.' >&2
  exit 2
fi

checksum=$(
  cd -- "$backup_dir"
  if command -v sha256sum >/dev/null; then
    sha256sum "$filename"
  else
    shasum -a 256 "$filename"
  fi
)
if [[ "$checksum" != "$(< "$manifest")" ]]; then
  echo 'SHA-256 provjera kopije nije uspjela.' >&2
  exit 1
fi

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
