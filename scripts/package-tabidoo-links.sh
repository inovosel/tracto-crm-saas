#!/usr/bin/env bash
# Package the reviewed working tree changes for offline transfer to the VPS.
set -euo pipefail
cd "$(dirname "$0")/.."
cat <<'HEADER'
#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/tracto-crm
action=${1:-preview}
cid=$(docker compose ps -q crm)
[[ -n "$cid" && "$cid" != *$'\n'* ]] || { echo 'Provjeri Compose projekt i servis crm.'; exit 1; }
docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$cid" | grep -Fx /app/data >/dev/null || { echo 'Nema trajnog volumena /app/data.'; exit 1; }
case "$action" in
  deploy|revert-code)
    docker compose config --services | grep -Fx postgres >/dev/null || { echo 'Provjeri aktivne Compose datoteke za PostgreSQL.'; exit 1; }
    docker exec "$cid" node -e "if(process.env.DB_BACKEND!=='postgres')process.exit(1)"
    patch=$(mktemp)
    trap 'rm -f "$patch"' EXIT
    cat > "$patch" <<'PATCH'
HEADER
git diff --no-ext-diff --no-color HEAD -- eracuni.mjs public/crm-customer-workspace.js public/crm-flex-import.js public/crm.html server.mjs
cat <<'MIDDLE'
PATCH
    [[ -s "$patch" ]] || exit 1
    flags=()
    if [[ "$action" == revert-code ]]; then flags=(-R); fi
    if git apply "${flags[@]}" --check "$patch" 2>/dev/null; then
      git apply "${flags[@]}" "$patch"
    elif ! git apply "${flags[@]}" --reverse --check "$patch" 2>/dev/null || [[ "$action" == revert-code ]]; then
      echo 'Verzija koda na VPS-u se razlikuje. Prekid bez prepisivanja.'; exit 1
    fi
    networks=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}' "$cid")
    docker compose build crm
    docker compose up -d --no-deps crm
    current=$(docker compose ps -q crm)
    if grep -Fxq nginx-proxy-manager_default <<<"$networks" && ! docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}' "$current" | grep -Fxq nginx-proxy-manager_default; then
      docker network connect nginx-proxy-manager_default "$current"
    fi
    for attempt in {1..30}; do
      if [[ $(docker inspect -f '{{.State.Health.Status}}' "$current") == healthy ]]; then echo 'CRM je spreman.'; exit 0; fi
      sleep 2
    done
    echo 'Provjeri docker compose ps crm i zapisnik servisa.'; exit 1 ;;
  preview|apply|undo) ;;
  *) echo 'preview | deploy | apply TOKEN | undo ID | revert-code'; exit 2 ;;
esac
docker compose exec -T crm node --input-type=module - --tracto "$action" "${2:-}" <<'NODE'
MIDDLE
cat scripts/link-tabidoo.mjs
echo NODE
