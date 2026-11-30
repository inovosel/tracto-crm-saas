#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Upotreba: scripts/backup-instance.sh ID DIREKTORIJ_INSTANCE DIREKTORIJ_KOPIJA [--postgres]' >&2
  exit 2
}

[[ $# -eq 3 || ( $# -eq 4 && ${4:-} == --postgres ) ]] || usage
instance_id=$1
[[ $instance_id =~ ^[a-z0-9][a-z0-9_-]*$ ]] || usage

umask 077
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
backup_root=$(cd -- "$3" && pwd -P)
filename=crm.sqlite
if [[ ${4:-} == --postgres ]]; then
  filename=crm.dump
fi

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
staging=$(mktemp -d "$backup_root/.pending-$instance_id-$timestamp-XXXXXX")
trap 'rm -f -- "$staging/$filename" "$staging/SHA256SUMS"; rmdir -- "$staging"' EXIT
staging_name=${staging##*/}
published="$backup_root/${staging_name#.pending-}"

if [[ $filename == crm.dump ]]; then
  "$script_dir/postgres-backup.sh" create "$instance_id" "$2" "$staging/$filename" >/dev/null
else
  "$script_dir/compose-instance.sh" "$instance_id" "$2" exec -T crm sh -eu -c '
    scratch=$(mktemp -d)
    trap "rm -f -- \"\$scratch/crm.sqlite\"; rmdir -- \"\$scratch\"" EXIT
    node db-backup.mjs create "$scratch/crm.sqlite" >&2
    cat "$scratch/crm.sqlite"
  ' > "$staging/$filename"
fi

if [[ ! -s "$staging/$filename" ]]; then
  echo 'Datoteka sigurnosne kopije je prazna.' >&2
  exit 1
fi
(
  cd -- "$staging"
  if command -v sha256sum >/dev/null; then
    sha256sum "$filename"
  else
    shasum -a 256 "$filename"
  fi
) > "$staging/SHA256SUMS"

if [[ -e "$published" || -L "$published" ]]; then
  echo 'Direktorij sigurnosne kopije već postoji.' >&2
  exit 1
fi
mv -- "$staging" "$published"
trap - EXIT
printf '%s\n' "$published"
