#!/bin/sh
# Installs or updates the AncientVoid access broker (EPIC-P97, ADR-0139).
# Run as root from a copy of the repository that only root can write:
#
#   /usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user <account>
#
# With --entry <host:port> --hub <https-origin> the same command sets up the entry origin, where a
# person at a device adds an access without a terminal (EPIC-P124 T124.3, entry-setup.sh).
# With --checkout <dir> it records the checkout that checks the Netz-Cockpit's target file (EPIC-P110
# T110.6, edit.sh netz); without it, the working directory of the hub's unit, when that is a checkout.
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
PRUEFER_NAME=scripts/netz-soll-pruefen.ts

die() { echo "install: $*" >&2; exit 1; }

user=${SUDO_USER:-}
service=1
trust=0
entry=""
hub=""
checkout=""
reset=0
sendTo=""
while [ $# -gt 0 ]; do
  case "$1" in
    --user) [ $# -ge 2 ] || die "--user braucht einen Kontonamen"; user=$2; shift 2 ;;
    --no-service) service=0; shift ;;
    --trust-source) trust=1; shift ;;
    --entry) [ $# -ge 2 ] || die "--entry braucht <host:port>"; entry=$2; shift 2 ;;
    --checkout) [ $# -ge 2 ] || die "--checkout braucht den Ordner eines Checkouts"; checkout=$2; shift 2 ;;
    --hub) [ $# -ge 2 ] || die "--hub braucht <https-origin>"; hub=$2; shift 2 ;;
    --reset-device) reset=1; shift ;;
    --an) [ $# -ge 2 ] || die "--an braucht den Namen eines Geräts im Tailscale-Netz"; sendTo=$2; shift 2 ;;
    *) die "unbekannte Option $1 (--user <konto>, --no-service, --trust-source, --checkout <ordner>, --entry <host:port> --hub <https-origin> [--reset-device] [--an <gerät>])" ;;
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
[ -z "$checkout" ] || [ -f "$checkout/$PRUEFER_NAME" ] || die "$checkout hat kein $PRUEFER_NAME — ein Checkout des Repos?"
command -v runuser >/dev/null || echo "install: Hinweis: runuser fehlt, die eigene Soll-Kopie des Kontos wird nicht geprüft" >&2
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

# EPIC-P110 T110.6 (netz.sollDatei): the Netz-Cockpit's own target file — root's, readable for the hub's
# account alone. It is created when missing: from the account's own copy when the hub's check accepts it,
# otherwise as an empty valid skeleton; an existing one is never touched. `netz-pruefer` names the check
# that `edit.sh netz` runs before a new version takes the place.
home=$(getent passwd "$user" | cut -d: -f6)
if [ -n "$checkout" ]; then
  # Checked above, before anything changed.
  printf '%s\n' "$checkout/$PRUEFER_NAME" > "$CONF/netz-pruefer"
elif [ ! -e "$CONF/netz-pruefer" ]; then
  # Without --checkout: the working directory of the hub's unit, when that is a checkout with the check.
  if unit_dir=$(systemctl --user -M "$user@.host" show ancientvoid-hub.service -p WorkingDirectory --value 2>/dev/null) &&
    [ -d "$unit_dir" ] && [ -f "$unit_dir/$PRUEFER_NAME" ]; then
    printf '%s\n' "$unit_dir/$PRUEFER_NAME" > "$CONF/netz-pruefer"
  fi
fi
if [ ! -e "$CONF/netz-soll.yaml" ]; then
  eigene=$home/.config/ancientvoid/netz-soll.yaml
  if [ -n "$home" ] && [ -r "$eigene" ] && [ -e "$CONF/netz-pruefer" ] && command -v runuser >/dev/null; then
    if runuser -u "$user" -- env -i PATH=/usr/bin:/bin "$NODE" "$(cat "$CONF/netz-pruefer")" "$eigene" >/dev/null 2>&1; then
      install -m 0640 -o root -g "$ACCOUNT" "$eigene" "$CONF/netz-soll.yaml"
      echo "install: netz-soll.yaml aus der vorhandenen Kopie des Kontos $user übernommen."
    else
      echo "install: Hinweis: die eigene Kopie des Kontos $user bestand die Prüfung nicht — leeres Gerüst. Prüfen: /usr/bin/node $(cat "$CONF/netz-pruefer") $eigene" >&2
    fi
  fi
  if [ ! -e "$CONF/netz-soll.yaml" ]; then
    # The same host as the hub would name itself without a file (toHostId of the hostname), no expectations.
    slug=$(hostname | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9-]\{1,\}/-/g; s/^-\{1,\}//; s/-\{1,\}$//')
    [ -n "$slug" ] || slug=hub
    label=$(hostname | cut -c1-60 | tr -d "'")
    [ -n "$label" ] || label=$slug
    cat > "$CONF/netz-soll.yaml" <<EOF
# EPIC-P110 T110.6: Soll-Datei des Netz-Cockpits (netz.sollDatei) — was im Netz sein soll, als Daten.
# Angelegt von install.sh als leeres Gerüst. Pflegen: sudo av-zugang-edit netz
stand: '$(date +%Y-%m-%d)'
quelle: von install.sh angelegt (leeres Gerüst)
hosts:
  - id: $slug
    label: '$label'
services: []
backups: []
dataStores: []
EOF
    chown root:"$ACCOUNT" "$CONF/netz-soll.yaml"
    chmod 0640 "$CONF/netz-soll.yaml"
  fi
fi
if [ -e "$CONF/netz-pruefer" ]; then
  chown root:"$ACCOUNT" "$CONF/netz-pruefer"
  chmod 0640 "$CONF/netz-pruefer"
fi
# The hub's account crosses the directory and reads this one file; nothing else in it.
setfacl -m "u:$user:x" "$CONF"
setfacl -m "u:$user:r" "$CONF/netz-soll.yaml"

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
echo "  Netz-Soll (EPIC-P110, netz.sollDatei):  sudo av-zugang-edit netz  → $CONF/netz-soll.yaml"
echo "  Prüfen (ohne sudo, als $user):  $LIB/install/verify.sh"

if [ -n "$entry" ]; then
  set -- "$LIB/install/entry-setup.sh" --entry "$entry" --hub "$hub" --user "$user"
  [ "$service" = 1 ] || set -- "$@" --no-service
  [ "$reset" = 0 ] || set -- "$@" --reset-device
  [ -z "$sendTo" ] || set -- "$@" --an "$sendTo"
  "$@"
fi
