#!/usr/bin/env bash
# Install as a root-owned file outside the checkout. Read one forced SSH command.
set -euo pipefail
umask 077
IFS= read -r command
if [[ $command =~ ^stage\ (main|staging)\ ([0-9a-f]{40})$ ]]; then
  exec /usr/local/sbin/tracto-stage "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
fi
[[ $command =~ ^deploy\ ([0-9a-f]{40})$ ]] || exit 64
sha=${BASH_REMATCH[1]}
cd /opt/tracto-crm
exec 9>/run/lock/tracto-crm-deploy.lock
flock -n 9 || exit 75
export GIT_TERMINAL_PROMPT=0
check_main() {
  git fetch --quiet origin refs/heads/main
  [[ $(git rev-parse FETCH_HEAD) == "$sha" ]] || { echo 'main se promijenio.' >&2; exit 1; }
}
check_main
# Keep the server's Compose files and application secrets outside the build context.
for file in compose.yaml compose.postgres.yaml compose.instance.yaml; do
  git diff --quiet "$sha" -- "$file" || { echo "Provjeri promjene u $file na VPS-u." >&2; exit 1; }
done
compose=(docker compose -p tracto-crm -f compose.yaml -f compose.postgres.yaml -f compose.npm.yaml -f compose.instance.yaml)
old=$(docker inspect -f '{{.Image}}' tracto-crm-crm-1)
[[ $old =~ ^sha256:[0-9a-f]{64}$ ]]
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
image="tracto-crm-release:$sha"
git archive "$sha" | docker build --build-arg "TRACTO_GIT_REVISION=$sha" -t "$image" - >/dev/null
backup_dir=/var/backups/tracto-crm
install -d -m 700 "$backup_dir"
backup=$(mktemp "$backup_dir/$sha.XXXXXXXX")
trap 'rm -rf -- "$tmp"; rm -f -- "$backup"' EXIT
"${compose[@]}" exec -T postgres sh -ec '
  export PGPASSWORD="$TRACTO_DB_PASSWORD"
  exec pg_dump -w -h 127.0.0.1 -U tracto_app -d "$POSTGRES_DB" -Fc --schema=tracto --exclude-table-data=tracto.sessions --no-privileges
' > "$backup"
[[ -s $backup ]]
"${compose[@]}" exec -T postgres pg_restore --file=/dev/null < "$backup"
mv "$backup" "$backup.dump"
trap 'rm -rf -- "$tmp"' EXIT
check_main
docker tag "$old" tracto-crm-release:previous
start() {
  printf 'services:\n  crm:\n    image: "%s"\n' "$1" > "$tmp/release.yaml" || return 1
  "${compose[@]}" -f "$tmp/release.yaml" up -d --no-deps --no-build --pull never --wait --wait-timeout 90 crm || return 1
  [[ $(docker inspect -f '{{.Image}}' tracto-crm-crm-1) == "$(docker image inspect -f '{{.Id}}' "$1")" ]]
}
if ! start "$image"; then
  echo 'Objava nije uspjela. Vraćam prethodnu sliku aplikacije.' >&2
  start tracto-crm-release:previous || { echo 'Potrebna je ručna intervencija!' >&2; exit 2; }
  exit 1
fi
echo "Objavljeno $sha"
