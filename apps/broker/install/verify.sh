#!/bin/sh
# AC-P97-7: run as the agents' account, without sudo. Every attempt to get at the
# broker's files or memory has to fail.
set -u
CONF=${AV_BROKER_CONF:-/etc/ancientvoid-broker}
LIB=/usr/local/lib/ancientvoid-broker
failed=0
ok() { echo "OK    $*"; }
bad() { echo "FAIL  $*"; failed=1; }
warn() { echo "WARN  $*"; }

[ "$(id -u)" != 0 ] || { echo "verify: als das Konto der Agenten ausführen, nicht als root" >&2; exit 2; }
[ -d "$CONF" ] || { echo "verify: $CONF fehlt - nicht installiert" >&2; exit 2; }

for path in "$CONF/secrets.env" "$CONF/rules.json" "$CONF/known_hosts"; do
  if cat "$path" >/dev/null 2>&1; then bad "$path ist lesbar"; else ok "$path nicht lesbar"; fi
done
if ls "$CONF/keys" >/dev/null 2>&1; then bad "$CONF/keys ist lesbar"; else ok "$CONF/keys nicht lesbar"; fi
# EPIC-P124: the entry origin's files — the device certificate above all — stay closed to this account.
for path in "$CONF/entry" "$CONF/mobile"; do
  if ls "$path" >/dev/null 2>&1; then bad "$path ist lesbar"; else ok "$path nicht lesbar"; fi
done

# ADR-0170: only the entry service may ask whether a password is right.
if [ -S /run/ancientvoid-unlock.sock ]; then
  if [ -w /run/ancientvoid-unlock.sock ]; then bad "Passwortprüfung ist für dieses Konto offen"; else ok "Passwortprüfung für dieses Konto verschlossen"; fi
fi

pid=$(systemctl show -p MainPID --value ancientvoid-broker.service 2>/dev/null)
[ "${pid:-0}" != 0 ] || pid=$(pgrep -o -u av-broker -f 'src/main\.ts' 2>/dev/null)
if [ -n "${pid:-}" ] && [ -d "/proc/$pid" ]; then
  for part in environ mem maps; do
    if (: < "/proc/$pid/$part") 2>/dev/null; then bad "/proc/$pid/$part ist zu öffnen"; else ok "/proc/$pid/$part verschlossen"; fi
  done
else
  bad "Vermittler läuft nicht"
fi

for path in /usr/local/bin/av-zugang /usr/local/bin/av-zugang-edit "$LIB" "$LIB/src" "$LIB"/src/*.ts "$LIB"/install/*.sh /etc/systemd/system/ancientvoid-broker.service "$CONF"; do
  if [ -e "$path" ] && [ -w "$path" ]; then bad "$path ist änderbar"; fi
done
[ "$failed" = 1 ] || ok "installierte Dateien nicht änderbar"

if list=$(/usr/local/bin/av-zugang list 2>&1); then ok "av-zugang list antwortet"; else bad "av-zugang list: $list"; fi
printf '%s\n' "$list" | grep '^Problem:' | while IFS= read -r line; do warn "$line"; done
case $(printf '%s\n' "$list" | grep '^Eingabe:' || true) in
  *"antwortet)") ok "Eingabe-Origin antwortet" ;;
  Eingabe:*) warn "Eingabe-Origin eingerichtet, antwortet nicht: systemctl status ancientvoid-enrollment.service" ;;
esac

groups=" $(id -nG) "
case "$groups" in *" docker "*) warn "$(id -un) ist in der Gruppe docker: damit ist jedes Programm dieses Kontos root und kann alles lesen. Der Schutz ist so nicht dicht." ;; esac
case "$groups" in *" wheel "* | *" sudo "*) warn "$(id -un) darf mit Passwort alles als root. Dicht ist das nur, wenn dieses Passwort in keiner Datei und keinem Verlauf steht, den ein Agent lesen kann." ;; esac
if command -v sudo >/dev/null 2>&1; then
  if sudo -n -l 2>/dev/null | grep -Eq 'NOPASSWD:[[:space:]]*(SETENV:[[:space:]]*)?ALL'; then warn "sudo ohne Passwort für alles ist erlaubt"; fi
fi
exit $failed
