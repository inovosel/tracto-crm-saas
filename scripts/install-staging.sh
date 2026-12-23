#!/usr/bin/env bash
# Run from the reviewed checkout or its extracted archive on the VPS.
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 1 ]] || { echo 'Upotreba kao root: bash scripts/install-staging.sh crm-test.tracto.hr'; exit 64; }
case $1 in crm-test.tracto.hr|test.crm.tracto.hr) ;; *) exit 64;; esac
cd "$(dirname "$0")/.."
docker inspect nginx-proxy-manager >/dev/null
[[ -x /usr/local/sbin/tracto-release && -f /etc/sudoers.d/tracto-deploy ]]
stage=/opt/tracto-staging
install -d -m 700 "$stage"
if [[ ! -e $stage/staging.env ]]; then
  tmp=$(mktemp "$stage/.env.XXXXXXXX")
  trap 'rm -f -- "$tmp"' EXIT
  {
    echo "STAGING_URL=https://$1"
    echo 'STAGING_EMAIL=admin@staging.example.test'
    for name in STAGING_PASSWORD STAGING_DB_PASSWORD STAGING_DB_ADMIN_PASSWORD; do
      value=$(openssl rand -hex 24)
      echo "$name=$value"
    done
  } > "$tmp"
  mv "$tmp" "$stage/staging.env"
fi
grep -Fxq "STAGING_URL=https://$1" "$stage/staging.env" || { echo 'Provjeri postojeći STAGING_URL.' >&2; exit 1; }
install -m 600 compose.staging.yaml "$stage/"
install -m 644 postgres-init.sql "$stage/"
STAGING_IMAGE=tracto-staging:check docker compose -p tracto-staging --env-file "$stage/staging.env" -f "$stage/compose.staging.yaml" config -q
install -m 700 scripts/deploy-staging.sh /usr/local/sbin/tracto-stage
if [[ ! -e $stage/previous-release ]]; then
  install -m 700 /usr/local/sbin/tracto-release "$stage/previous-release"
fi
install -m 700 scripts/deploy-production.sh /usr/local/sbin/tracto-release
echo 'Pokreni GitHub Actions za staging. Početna prijava je u /opt/tracto-staging/staging.env.'
