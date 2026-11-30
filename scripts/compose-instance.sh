#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Upotreba: scripts/compose-instance.sh ID DIREKTORIJ [--postgres] [--source-data] COMPOSE_NAREDBA [ARGUMENTI]' >&2
  exit 2
}

[[ $# -ge 3 ]] || usage
instance_id=$1
[[ $instance_id =~ ^[a-z0-9][a-z0-9_-]*$ ]] || usage
if [[ ! -d $2 || ! -r "$2/.env" ]]; then
  echo 'U direktoriju instance mora postojati čitljiva .env datoteka.' >&2
  exit 2
fi
instance_dir=$(cd -- "$2" && pwd -P)
project_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
shift 2

files=(-f "$project_dir/compose.yaml")
while [[ $# -gt 0 ]]; do
  case $1 in
    --postgres) files+=(-f "$project_dir/compose.postgres.yaml"); shift ;;
    --source-data) files+=(-f "$project_dir/compose.instance.yaml"); shift ;;
    -*) usage ;;
    *) break ;;
  esac
done
[[ $# -gt 0 ]] || usage

git_revision=''
case $1 in
  build|up|create|run)
    if git -C "$project_dir" rev-parse --is-inside-work-tree >/dev/null 2>&1 &&
       git_status=$(git -C "$project_dir" status --porcelain) && [[ -z $git_status ]]; then
      git_revision=$(git -C "$project_dir" rev-parse HEAD)
    fi
    ;;
esac

# Compose normally gives shell variables priority over the selected .env file.
exec env -u PORT -u POSTGRES_DB -u POSTGRES_PASSWORD -u POSTGRES_ADMIN_PASSWORD \
  "TRACTO_GIT_REVISION=$git_revision" "TRACTO_ENV_FILE=$instance_dir/.env" "TRACTO_SOURCE_DIR=$instance_dir/instance-data" \
  docker compose --project-directory "$project_dir" --project-name "tracto-$instance_id" \
  --env-file "$instance_dir/.env" "${files[@]}" "$@"
