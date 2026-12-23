#!/usr/bin/env bash
# Disposable project with no host ports, production files or credentials.
set -euo pipefail
project=tracto-check-$(openssl rand -hex 6)
export STAGING_IMAGE="$project:check" STAGING_URL=https://staging.example.test STAGING_EMAIL=admin@example.test
export STAGING_PASSWORD=$(openssl rand -hex 20)
export STAGING_DB_PASSWORD=$(openssl rand -hex 20)
export STAGING_DB_ADMIN_PASSWORD=$(openssl rand -hex 20)
compose=(docker compose --env-file /dev/null -p "$project" -f compose.staging.yaml)
cleanup(){
  "${compose[@]}" down -v
  docker image rm "$STAGING_IMAGE" >/dev/null
}
trap cleanup EXIT
docker build -q -t "$STAGING_IMAGE" .
"${compose[@]}" up -d --wait --wait-timeout 120
for network in proxy database; do
  [[ $(docker network inspect -f '{{.Internal}}' "${project}_$network") == true ]]
done
docker run --rm --network "${project}_proxy" "$STAGING_IMAGE" node -e '
  fetch("http://tracto-staging-web:8080/healthz").then(r=>{if(!r.ok)process.exit(1)})'
"${compose[@]}" exec -T stage-web node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
assert.equal(readFileSync('/proc/net/route','utf8').split('\n').some(row=>row.split(/\s+/)[1]==='00000000'),false);
const url='http://127.0.0.1:8080';
const login=await fetch(url+'/login');
assert.match(await login.text(),/STAGING/);
assert.match(login.headers.get('x-robots-tag'),/noindex/);
const response=await fetch(url+'/login',{method:'POST',redirect:'manual',headers:{Origin:process.env.APP_URL},
  body:new URLSearchParams({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})});
assert.ok([302,303].includes(response.status));
const cookie=response.headers.get('set-cookie').split(';')[0];
const state=await (await fetch(url+'/api/crm/state',{headers:{cookie}})).json();
assert.equal(state.staging,true);
assert.equal(state.demo.enabled,true);
assert.equal(state.autoImages,false);
assert.equal(state.eracuniCheckConfigured,false);
assert.equal(state.eracuniCatalogConfigured,false);
assert.ok(!state.googleSsoConfigured);
assert.equal(process.env.PGDATABASE,'tracto_stage');
console.log('Staging login, demo, proxy, isolated networks and disabled integrations OK');
JS
