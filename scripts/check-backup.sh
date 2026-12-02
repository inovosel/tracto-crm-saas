#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Upotreba: scripts/check-backup.sh ID DIREKTORIJ_KOPIJA MAKSIMALNA_STAROST_U_MINUTAMA [--postgres]' >&2
  exit 2
}

[[ $# -eq 3 || ( $# -eq 4 && ${4:-} == --postgres ) ]] || usage
instance_id=$1
max_age=$3
[[ $instance_id =~ ^[a-z0-9][a-z0-9_-]*$ && $max_age =~ ^[1-9][0-9]{0,8}$ ]] || usage

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source "$script_dir/backup-integrity.sh"
backup_root=$(cd -- "$2" && pwd -P)
filename=crm.sqlite
if [[ ${4:-} == --postgres ]]; then
  filename=crm.dump
fi

# Names contain the UTC timestamp of the backup run. The suffix only makes a name unique.
export LC_ALL=C
shopt -s nullglob
pattern="^${instance_id}-[0-9]{8}T[0-9]{6}Z-[[:alnum:]]{6}$"
latest=''
for directory in "$backup_root"/"$instance_id"-*; do
  if [[ ${directory##*/} =~ $pattern ]]; then
    latest=$directory
  fi
done

if [[ -z $latest ]]; then
  echo 'Nema dovršene kopije za odabranu instancu.' >&2
  exit 1
fi

verify_backup_archive "$latest" "$filename"
fresh=$(find "$latest/$filename" -mmin "-$max_age" -print)
if [[ -z $fresh ]]; then
  echo "Najnovija kopija starija je od dopuštenog praga ($max_age min)." >&2
  exit 1
fi

printf '%s\n' "$latest"
