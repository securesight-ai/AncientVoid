#!/bin/sh
# Installs or updates the AncientVoid access broker (EPIC-P97, ADR-0139).
# Run as root from a copy of the repository that only root can write:
#
#   /usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user <account>
#
# With --entry <host:port> --hub <https-origin> the same command sets up the entry origin, where a
# person at a device adds an access without a terminal (EPIC-P124 T124.3, entry-setup.sh).
# Existing configuration is never overwritten. Undo: uninstall.sh
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

NODE=/usr/bin/node
LIB=/usr/local/lib/ancientvoid-broker
BIN=/usr/local/bin/av-zugang
EDIT=/usr/local/bin/av-zugang-edit
CONF=/etc/ancientvoid-broker
UNIT=/etc/systemd/system/ancientvoid-broker.service
ACCOUNT=av-broker

die() { echo "install: $*" >&2; exit 1; }

user=${SUDO_USER:-}
service=1
trust=0
entry=""
hub=""
reset=0
sendTo=""
while [ $# -gt 0 ]; do
  case "$1" in
    --user) [ $# -ge 2 ] || die "--user braucht einen Kontonamen"; user=$2; shift 2 ;;
    --no-service) service=0; shift ;;
    --trust-source) trust=1; shift ;;
    --entry) [ $# -ge 2 ] || die "--entry braucht <host:port>"; entry=$2; shift 2 ;;
    --hub) [ $# -ge 2 ] || die "--hub braucht <https-origin>"; hub=$2; shift 2 ;;
    --reset-device) reset=1; shift ;;
    --an) [ $# -ge 2 ] || die "--an braucht den Namen eines Geräts im Tailscale-Netz"; sendTo=$2; shift 2 ;;
    *) die "unbekannte Option $1 (--user <konto>, --no-service, --trust-source, --entry <host:port> --hub <https-origin> [--reset-device] [--an <gerät>])" ;;
  esac
done
if [ -n "$entry" ] || [ -n "$hub" ]; then
  [ -n "$entry" ] && [ -n "$hub" ] || die "--entry <host:port> und --hub <https-origin> gehören zusammen"
else
  [ "$reset" = 0 ] && [ -z "$sendTo" ] || die "--reset-device und --an <gerät> gehören zu --entry <host:port> --hub <https-origin>"
fi
here=$(cd "$(dirname "$0")" && pwd -P)
source_dir=$(dirname "$here")
if [ -n "$entry" ]; then
  # The arguments of the entry origin are checked here too, before anything changes.
  set -- "$here/entry-setup.sh" --check --entry "$entry" --hub "$hub"
  [ "$reset" = 0 ] || set -- "$@" --reset-device
  [ -z "$sendTo" ] || set -- "$@" --an "$sendTo"
  [ "$service" = 1 ] || set -- "$@" --no-service
  "$@"
fi

# Everything is checked before anything is changed.
[ "$(id -u)" = 0 ] || die "braucht root"
[ -n "$user" ] || die "--user <konto> fehlt (das Konto, unter dem Hub und Agenten laufen)"
uid=$(id -u "$user" 2>/dev/null) || die "Konto $user gibt es nicht"
[ "$uid" != 0 ] || die "root als zugelassenes Konto ergibt keinen Schutz"
[ -x "$NODE" ] || die "$NODE fehlt (Node ab 22.18)"
[ -z "$(find -L "$NODE" ! -user root -print -o -perm /022 -print)" ] || die "$NODE ist für andere als root änderbar"
"$NODE" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' || die "Node ab 22.18 nötig"
command -v setfacl >/dev/null || die "setfacl fehlt (Paket acl)"
# What runs here as root must not be changeable by the account it protects against.
writable() {
  [ -n "$(find "$source_dir" \( ! -user root -o -perm /022 \) ! -type l -print | head -n 1)" ] && return 0
  dir=$source_dir
  while [ "$dir" != / ]; do
    dir=$(dirname "$dir")
    [ -n "$(find "$dir" -maxdepth 0 \( ! -user root -o -perm /022 \) ! -perm -1000 -print)" ] && return 0
  done
  return 1
}
if [ "$trust" = 0 ] && writable; then
  die "$source_dir ist nicht allein von root beschreibbar. Ein Agent könnte ändern, was hier als root läuft.
       Lege eine eigene Kopie an (docs/zugaenge-vermittler.md) oder bestätige mit --trust-source."
fi
command -v ssh >/dev/null || echo "install: Hinweis: ssh fehlt, SSH-Regeln werden nicht funktionieren" >&2

if ! id "$ACCOUNT" >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /nonexistent --no-create-home --shell "$(command -v nologin || echo /bin/false)" "$ACCOUNT"
fi

umask 022
rm -rf "$LIB"
install -d -m 0755 -o root -g root "$LIB" "$LIB/src" "$LIB/install"
install -m 0644 -o root -g root "$source_dir"/src/*.ts "$LIB/src/"
printf '{ "type": "module" }\n' > "$LIB/package.json"
for script in "$here"/*.sh; do
  install -m 0755 -o root -g root "$script" "$LIB/install/"
done

printf '#!/bin/sh\nexec %s %s/src/client.ts "$@"\n' "$NODE" "$LIB" > "$BIN"
printf '#!/bin/sh\nexec %s/install/edit.sh "$@"\n' "$LIB" > "$EDIT"
chown root:root "$BIN" "$EDIT"
chmod 0755 "$BIN" "$EDIT"

install -d -m 0750 -o root -g "$ACCOUNT" "$CONF" "$CONF/keys"
[ -e "$CONF/secrets.env" ] || install -m 0640 -o root -g "$ACCOUNT" "$here/secrets.env.template" "$CONF/secrets.env"
[ -e "$CONF/rules.json" ] || install -m 0640 -o root -g "$ACCOUNT" "$here/rules.json.template" "$CONF/rules.json"
[ -e "$CONF/known_hosts" ] || : > "$CONF/known_hosts"
printf '%s\n' "$user" > "$CONF/user"
# Whatever was put here by hand gets the owner and mode the broker needs. mobile/ and entry/ belong
# to other scripts: the device certificate and the CA key stay closed to the broker's account.
find "$CONF" -path "$CONF/mobile" -prune -o -path "$CONF/entry" -prune -o -type d -exec chown root:"$ACCOUNT" {} + -exec chmod 0750 {} +
find "$CONF" -path "$CONF/mobile" -prune -o -path "$CONF/entry" -prune -o -type f -exec chown root:"$ACCOUNT" {} + -exec chmod 0640 {} +

install -d -m 0755 "$(dirname "$UNIT")"
sed "s/@UID@/$uid/g" "$here/ancientvoid-broker.service" > "$UNIT"
chmod 0644 "$UNIT"
install -m 0644 -o root -g root "$here/ancientvoid-enrollment.service" "$here/ancientvoid-unlock.socket" "$here/ancientvoid-unlock@.service" "$(dirname "$UNIT")/"

if [ "$service" = 1 ]; then
  systemctl daemon-reload
  systemctl enable --quiet ancientvoid-broker.service
  systemctl restart ancientvoid-broker.service
  sleep 1
  systemctl is-active --quiet ancientvoid-broker.service || die "Dienst läuft nicht: journalctl -u ancientvoid-broker.service"
  # An update without --entry: an entry origin that is set up runs the new code as well.
  if [ -z "$entry" ] && [ -e "$CONF/entry.conf" ]; then
    systemctl enable --quiet --now ancientvoid-unlock.socket
    systemctl try-restart ancientvoid-enrollment.service
  fi
fi

"$LIB/install/apply.sh" || echo "install: Hinweis: sudo-Regeln nicht übernommen, siehe apply.sh" >&2

echo "install: fertig für das Konto $user."
echo "  Werte eintragen:  sudo av-zugang-edit secrets"
echo "  Regeln:           sudo av-zugang-edit rules"
echo "  Prüfen (ohne sudo, als $user):  $LIB/install/verify.sh"

if [ -n "$entry" ]; then
  set -- "$LIB/install/entry-setup.sh" --entry "$entry" --hub "$hub" --user "$user"
  [ "$service" = 1 ] || set -- "$@" --no-service
  [ "$reset" = 0 ] || set -- "$@" --reset-device
  [ -z "$sendTo" ] || set -- "$@" --an "$sendTo"
  "$@"
fi
