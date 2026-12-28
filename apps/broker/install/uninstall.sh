#!/bin/sh
# Removes the AncientVoid access broker. Configuration and values stay unless --purge.
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
UNIT=/etc/systemd/system/ancientvoid-broker.service
ACCOUNT=av-broker

die() { echo "uninstall: $*" >&2; exit 1; }

purge=0
service=1
while [ $# -gt 0 ]; do
  case "$1" in
    --purge) purge=1; shift ;;
    --no-service) service=0; shift ;;
    *) die "unbekannte Option $1 (--purge, --no-service)" ;;
  esac
done
[ "$(id -u)" = 0 ] || die "braucht root"

if [ "$service" = 1 ] && [ -e "$UNIT" ]; then
  systemctl disable --now --quiet ancientvoid-broker.service || die "Dienst ließ sich nicht stoppen"
fi
# The entry origin belongs to the broker: without it, nobody reaches the page (EPIC-P124).
if [ "$service" = 1 ]; then systemctl disable --now --quiet ancientvoid-enrollment.service ancientvoid-unlock.socket 2>/dev/null || true; fi
rm -f "$UNIT" /etc/systemd/system/ancientvoid-enrollment.service /etc/systemd/system/ancientvoid-unlock.socket "/etc/systemd/system/ancientvoid-unlock@.service" /etc/sudoers.d/ancientvoid-broker "$CONF/sudo-applied" /usr/local/bin/av-zugang /usr/local/bin/av-zugang-edit
rm -rf /usr/local/lib/ancientvoid-broker
[ "$service" = 1 ] && systemctl daemon-reload

if [ "$purge" = 1 ]; then
  rm -rf "$CONF"
  if id "$ACCOUNT" >/dev/null 2>&1; then userdel "$ACCOUNT"; fi
  if getent group "$ACCOUNT" >/dev/null; then groupdel "$ACCOUNT"; fi
  echo "uninstall: entfernt, samt Werten, Regeln, Schlüsseln und Konto."
else
  echo "uninstall: Dienst und Programme entfernt. Werte und Regeln bleiben in $CONF (mit --purge auch diese)."
fi
