#!/usr/bin/env bash
# Run the production script with fake Git and Docker and only temporary paths.
set -eu
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export trace="$tmp/events" sha=1111111111111111111111111111111111111111
sed -e "s|/usr/local/sbin/tracto-stage|$tmp/stage|g" -e "s|/opt/tracto-crm|$tmp|g" -e "s|/run/lock|$tmp|g" -e "s|/var/backups/tracto-crm|$tmp/backups|g" scripts/deploy-production.sh > "$tmp/deploy"
cat > "$tmp/git" <<'GIT'
#!/bin/bash
case $1 in
 rev-parse) echo "${head:-$sha}";;
 archive) echo test;;
 fetch|diff) exit 0;;
 *) exit 1;;
esac
GIT
cat > "$tmp/docker" <<'DOCKER'
#!/bin/bash
case $1 in
 build) cat >/dev/null;;
 inspect|image) printf 'sha256:%064d\n' 0;;
 tag) exit 0;;
 compose)
   case "$*" in
     *pg_dump*) echo backup; echo dump >> "$trace";;
     *pg_restore*) cat >/dev/null; echo verify >> "$trace"; exit "${bad:-0}";;
     *' up -d '*)
       for arg; do
         if [[ $arg == */release.yaml ]]; then
           if grep -q previous "$arg"; then echo rollback >> "$trace"; exit 0; fi
           echo release >> "$trace"; exit "${fail:-0}"
         fi
       done
       exit 1;;
     *) exit 1;;
   esac;;
 *) exit 1;;
esac
DOCKER
printf '#!/bin/bash\nexit 0\n' > "$tmp/flock"
chmod +x "$tmp/git" "$tmp/docker" "$tmp/flock"
export PATH="$tmp:$PATH"
if bash "$tmp/deploy" <<<"deploy $sha; id"; then exit 1; fi
if head=wrong bash "$tmp/deploy" <<<"deploy $sha"; then exit 1; fi
[[ ! -e $trace ]]
if bad=1 bash "$tmp/deploy" <<<"deploy $sha"; then exit 1; fi
[[ $(cat "$trace") == $'dump\nverify' ]]
: > "$trace"
if fail=1 bash "$tmp/deploy" <<<"deploy $sha"; then exit 1; fi
[[ $(cat "$trace") == $'dump\nverify\nrelease\nrollback' ]]
: > "$trace"
bash "$tmp/deploy" <<<"deploy $sha"
[[ $(cat "$trace") == $'dump\nverify\nrelease' ]]

cat > "$tmp/stage" <<'STAGE'
#!/bin/bash
echo "$1 $2" > "$trace"
STAGE
chmod +x "$tmp/stage"
for ref in main staging; do
  bash "$tmp/deploy" <<<"stage $ref $sha"
  [[ $(cat "$trace") == "$ref $sha" ]]
done
if bash "$tmp/deploy" <<<"stage feature $sha"; then exit 1; fi
if bash "$tmp/deploy" <<<"stage main $sha; id"; then exit 1; fi
