#!/bin/sh
# Edits the broker's files:  sudo av-zugang-edit secrets|rules|hosts
#
# Not sudoedit: that hands the editor a copy the agents' account can read, and
# runs it with that account's settings (undo history, plugins). Here the editor
# runs as root, without settings, and writes no copy.
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
LIB=/usr/local/lib/ancientvoid-broker
die() { echo "av-zugang-edit: $*" >&2; exit 1; }

case "${1:-}" in
  secrets) file=$CONF/secrets.env ;;
  rules) file=$CONF/rules.json ;;
  hosts) file=$CONF/known_hosts ;;
  *) die "Aufruf: sudo av-zugang-edit secrets|rules|hosts" ;;
esac
[ "$(id -u)" = 0 ] || die "braucht root: sudo av-zugang-edit $1"
[ -f "$file" ] || die "$file fehlt - zuerst install.sh ausführen"
[ -z "${TMUX:-}${STY:-}" ] || echo "av-zugang-edit: Hinweis: In tmux/screen kann dein Konto den Bildschirm mitlesen." >&2

clean() { env -i PATH="$PATH" HOME=/root TERM="${TERM:-xterm}" LANG="${LANG:-C.UTF-8}" "$@"; }
if [ -x /usr/bin/nano ]; then
  clean /usr/bin/nano --ignorercfiles "$file"
elif [ -x /usr/bin/vim ]; then
  clean /usr/bin/vim -N -u NONE -i NONE -n -c 'set noundofile nobackup' "$file"
elif [ -x /usr/bin/nvim ]; then
  clean /usr/bin/nvim -u NONE -i NONE -n -c 'set noundofile nobackup' "$file"
else
  die "nano, vim oder nvim fehlt"
fi
# Some editors replace the file; the broker must stay able to read it.
chown root:av-broker "$file"
chmod 0640 "$file"

case "$1" in
  rules)
    "$LIB/install/apply.sh" || die "Regeln noch nicht gültig - denselben Befehl erneut ausführen"
    echo "Prüfen:  av-zugang list  und  av-zugang check"
    ;;
  secrets) echo "Prüfen:  av-zugang check" ;;
esac
