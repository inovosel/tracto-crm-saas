#!/usr/bin/env bash
# Run once as root on the Tracto VPS, with a dedicated public key on stdin.
set -euo pipefail
umask 077
[[ $EUID == 0 ]]
cd /opt/tracto-crm
command -v sudo >/dev/null
command -v flock >/dev/null
command -v visudo >/dev/null
[[ -f compose.npm.yaml && -f .env && -d instance-data ]]
docker inspect tracto-crm-crm-1 tracto-crm-postgres-1 >/dev/null
GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code origin refs/heads/main >/dev/null
if id tracto-deploy >/dev/null 2>&1 || [[ -e /etc/sudoers.d/tracto-deploy ]]; then
  echo 'Račun ili pravilo već postoji. Provjeri prije promjene.' >&2
  exit 1
fi
read -r type key comment
[[ $type == ssh-ed25519 && $key =~ ^[A-Za-z0-9+/=]+$ ]]
printf '%s %s\n' "$type" "$key" | ssh-keygen -lf - >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '%s\n' 'tracto-deploy ALL=(root) NOPASSWD: /usr/local/sbin/tracto-release ""' > "$tmp/policy"
visudo -cf "$tmp/policy"
install -o root -g root -m 700 scripts/deploy-production.sh /usr/local/sbin/tracto-release
useradd --create-home --shell /bin/sh tracto-deploy
install -d -o root -g root -m 755 /home/tracto-deploy/.ssh
chown root:root /home/tracto-deploy
chmod 755 /home/tracto-deploy
install -o root -g root -m 440 "$tmp/policy" /etc/sudoers.d/tracto-deploy
printf '%s %s %s\n' 'restrict,command="echo \"$SSH_ORIGINAL_COMMAND\" | /usr/bin/sudo -n -H /usr/local/sbin/tracto-release"' "$type" "$key" > "$tmp/key"
install -o root -g root -m 644 "$tmp/key" /home/tracto-deploy/.ssh/authorized_keys
echo 'TRACTO_KNOWN_HOSTS'
awk '{print "88.222.221.143",$1,$2}' /etc/ssh/ssh_host_ed25519_key.pub
