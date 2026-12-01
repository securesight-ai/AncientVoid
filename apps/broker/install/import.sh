#!/bin/sh
# Copies the entries of the account's old secrets file into the broker's.
# The old file stays as it is.  sudo .../import.sh [--from <file>]
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
LIB=/usr/local/lib/ancientvoid-broker
die() { echo "import: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "braucht root"
[ -r "$CONF/user" ] || die "$CONF/user fehlt - zuerst install.sh ausführen"
user=$(cat "$CONF/user")
uid=$(id -u "$user")
from=$(getent passwd "$user" | cut -d: -f6)/.config/ancientvoid/secrets.env
case "${1:-}" in
  "") ;;
  --from) [ $# -eq 2 ] || die "--from braucht eine Datei"; from=$2 ;;
  *) die "unbekannte Option $1 (--from <datei>)" ;;
esac
[ -e "$from" ] || die "$from gibt es nicht"
exec /usr/bin/node "$LIB/src/import.ts" --config "$CONF" --from "$from" --uid "$uid"
