#!/bin/sh
# Turns the sudo rules of rules.json into /etc/sudoers.d/ancientvoid-broker.
# Run as root after changing them:  sudo /usr/local/lib/ancientvoid-broker/install/apply.sh
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
LIB=/usr/local/lib/ancientvoid-broker
TARGET=/etc/sudoers.d/ancientvoid-broker
# The service cannot read sudoers.d; this copy tells it what is in force.
COPY=$CONF/sudo-applied

die() { echo "apply: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "braucht root"
[ -r "$CONF/user" ] || die "$CONF/user fehlt - zuerst install.sh ausführen"
user=$(cat "$CONF/user")

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Broken rules.json must not silently drop rules that are in force.
/usr/bin/node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$CONF/rules.json" 2>/dev/null ||
  die "rules.json ist kein JSON - nichts geändert"
/usr/bin/node "$LIB/src/sudoers.ts" --config "$CONF" --user "$user" > "$work/sudoers"

if [ ! -s "$work/sudoers" ]; then
  rm -f "$TARGET" "$COPY"
  echo "apply: keine sudo-Regeln in Kraft"
  exit 0
fi
command -v visudo >/dev/null || die "visudo fehlt - sudo ist nicht installiert"
visudo -cqf "$work/sudoers" || die "sudo lehnt die erzeugte Datei ab - nichts geändert"
install -d -m 0750 -o root -g root /etc/sudoers.d
install -m 0440 -o root -g root "$work/sudoers" "$TARGET"
install -m 0640 -o root -g av-broker "$work/sudoers" "$COPY"
echo "apply: in Kraft für $user:"
grep -v '^#' "$TARGET" | sed 's/^[^:]*:[^:]*: /  sudo -n /'
grep -Eq '^[@#]includedir[[:space:]]+/etc/sudoers\.d' /etc/sudoers || echo "apply: WARNUNG - /etc/sudoers liest /etc/sudoers.d nicht ein" >&2
