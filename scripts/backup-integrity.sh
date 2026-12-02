# Sourced by the backup, validation and restore scripts.
backup_checksum() (
  cd -- "$1" || exit
  if command -v sha256sum >/dev/null; then
    sha256sum "$2"
  else
    shasum -a 256 "$2"
  fi
)

verify_backup_archive() {
  local directory=$1 filename=$2
  local archive="$directory/$filename" manifest="$directory/SHA256SUMS" checksum
  if [[ ! -f "$archive" || ! -r "$archive" || ! -s "$archive" ||
        ! -f "$manifest" || ! -r "$manifest" ]]; then
    echo 'Odaberi direktorij s čitljivom kopijom odgovarajuće baze i datotekom SHA256SUMS.' >&2
    return 2
  fi

  checksum=$(backup_checksum "$directory" "$filename") || return 1
  if [[ "$checksum" != "$(< "$manifest")" ]]; then
    echo 'SHA-256 provjera kopije nije uspjela.' >&2
    return 1
  fi
}
