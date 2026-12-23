#!/usr/bin/env bash
# Executed from a fixed root-owned location by the installed release script.
set -euo pipefail
umask 077
[[ $# == 2 && $1 =~ ^(main|staging)$ && $2 =~ ^[0-9a-f]{40}$ ]] || exit 64
branch=$1
sha=$2
exec 9>/run/lock/tracto-crm-deploy.lock
flock -n 9 || exit 75
export GIT_TERMINAL_PROMPT=0
cd /opt/tracto-crm
check_ref() {
  git fetch --quiet origin "refs/heads/$branch"
  [[ $(git rev-parse FETCH_HEAD) == "$sha" ]] || { echo 'Grana je izmijenjena. Ponovi provjere.' >&2; exit 1; }
}
check_ref
stage=/opt/tracto-staging
[[ -s $stage/staging.env && -s $stage/compose.staging.yaml && -s $stage/postgres-init.sql ]]
docker inspect nginx-proxy-manager >/dev/null
export STAGING_IMAGE="tracto-staging:$sha"
git archive "$sha" | docker build --build-arg "TRACTO_GIT_REVISION=$sha" -t "$STAGING_IMAGE" - >/dev/null
check_ref
cd "$stage"
compose=(docker compose --env-file staging.env -p tracto-staging -f compose.staging.yaml)
old=$(docker inspect -f '{{.Image}}' tracto-staging-stage-web-1 2>/dev/null || true)
start() {
  "${compose[@]}" up -d --no-build --wait --wait-timeout 120 stage-web
}
if ! start; then
  if [[ $old =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo 'Vraćam prethodnu staging sliku.' >&2
    docker tag "$old" tracto-staging:previous
    STAGING_IMAGE=tracto-staging:previous start
  fi
  exit 1
fi
network=tracto-staging_proxy
[[ $(docker network inspect -f '{{.Internal}}' "$network") == true ]]
if ! docker network inspect -f '{{range .Containers}}{{println .Name}}{{end}}' "$network" | grep -Fxq nginx-proxy-manager; then
  docker network connect "$network" nginx-proxy-manager
fi
echo "Staging $branch $sha · tracto-staging-web:8080"
