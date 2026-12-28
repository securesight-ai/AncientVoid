#!/bin/sh
# Edits the broker's files:  sudo av-zugang-edit secrets|rules|hosts|netz
#
# Not sudoedit: that hands the editor a copy the agents' account can read, and
# runs it with that account's settings (undo history, plugins). Here the editor
# runs as root, without settings, and writes no copy.
#
# `netz` is the Netz-Cockpit's own target file (EPIC-P110 T110.6, netz.sollDatei): the
# hub reads it, so it lies in the broker's directory under root, readable for the hub's
# account alone. The editor changes a copy that only root and that account can read; the
# hub's own check (scripts/netz-soll-pruefen.ts, run as the hub's account) has to accept
# it before it takes the file's place — what the hub could not read never gets there.
# `sudo av-zugang-edit netz <Datei>` takes a finished version (the build from the Vault-SSOT)
# the same way, without an editor.
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
LIB=/usr/local/lib/ancientvoid-broker
ACCOUNT=av-broker
die() { echo "av-zugang-edit: $*" >&2; exit 1; }

case "${1:-}" in
  secrets) file=$CONF/secrets.env ;;
  rules) file=$CONF/rules.json ;;
  hosts) file=$CONF/known_hosts ;;
  netz) file=$CONF/netz-soll.yaml ;;
  *) die "Aufruf: sudo av-zugang-edit secrets|rules|hosts|netz" ;;
esac
[ "$(id -u)" = 0 ] || die "braucht root: sudo av-zugang-edit $1"
[ -f "$file" ] || die "$file fehlt - zuerst install.sh ausführen"
[ -z "${TMUX:-}${STY:-}" ] || echo "av-zugang-edit: Hinweis: In tmux/screen kann dein Konto den Bildschirm mitlesen." >&2

clean() { env -i PATH="$PATH" HOME=/root TERM="${TERM:-xterm}" LANG="${LANG:-C.UTF-8}" "$@"; }

# The editor: nano, vim or nvim, as root without settings. `AV_ZUGANG_EDITOR` names a program that stands
# in for it — root sets it, sudo resets the environment, so only root's own call can; the container test
# (test/container/run.sh) uses it to drive the netz path without a terminal editor.
editor() {
  if [ -n "${AV_ZUGANG_EDITOR:-}" ]; then clean "$AV_ZUGANG_EDITOR" "$1"; return; fi
  if [ -x /usr/bin/nano ]; then clean /usr/bin/nano --ignorercfiles "$1"
  elif [ -x /usr/bin/vim ]; then clean /usr/bin/vim -N -u NONE -i NONE -n -c 'set noundofile nobackup' "$1"
  elif [ -x /usr/bin/nvim ]; then clean /usr/bin/nvim -u NONE -i NONE -n -c 'set noundofile nobackup' "$1"
  else die "nano, vim oder nvim fehlt"
  fi
}

if [ "$1" = netz ]; then
  # Who reads the file, and what checks it: both written by install.sh.
  user=$(cat "$CONF/user")
  pruefer=$(cat "$CONF/netz-pruefer" 2>/dev/null || true)
  home=$(getent passwd "$user" | cut -d: -f6)
  [ -n "$pruefer" ] && [ -n "$home" ] || die "kein Prüfer eingetragen - zuerst: install.sh --checkout <Ordner, aus dem der Hub läuft>"
  # `/usr/sbin` on Debian, `/usr/bin` on Arch: the PATH above has both.
  command -v runuser >/dev/null || die "runuser fehlt (util-linux)"
  [ -x /usr/bin/node ] || die "/usr/bin/node fehlt"
  [ $# -le 2 ] || die "Aufruf: sudo av-zugang-edit netz [<Datei, die an die Stelle soll>]"

  # The copy: a directory only root and the hub's account reach, the file readable by that account
  # for the check — the final place has the same access (install.sh sets it).
  tmp=$(mktemp -d /run/ancientvoid-broker-netz.XXXXXX)
  trap 'rm -rf "$tmp"' EXIT INT TERM
  chown root:"$user" "$tmp"
  chmod 0750 "$tmp"
  cp "$file" "$tmp/netz-soll.yaml"
  chown root:"$user" "$tmp/netz-soll.yaml"
  chmod 0640 "$tmp/netz-soll.yaml"

  if [ $# -eq 2 ]; then
    # A file named: its version takes the place when the check accepts it — no editor (the build from
    # the Vault-SSOT writes such a file: npm run netz:soll -- --out …).
    [ -r "$2" ] || die "$2 ist nicht lesbar"
    cat "$2" > "$tmp/netz-soll.yaml"
    runuser -u "$user" -- env -i PATH=/usr/bin:/bin /usr/bin/node "$pruefer" "$tmp/netz-soll.yaml" ||
      die "die Fassung aus $2 ist ungültig, die geltende bleibt"
  else
    while :; do
      editor "$tmp/netz-soll.yaml"
      # The hub's own check, as the hub's account (the contract lives in the hub's code; the broker
      # uses the standard library only). Its yes is what lets the file take its place.
      if runuser -u "$user" -- env -i PATH=/usr/bin:/bin /usr/bin/node "$pruefer" "$tmp/netz-soll.yaml"; then break; fi
      printf 'av-zugang-edit: die Datei ist ungültig, die geltende Fassung ist unverändert. [E]rneut bearbeiten, sonst Abbruch: '
      read -r antwort || antwort=
      case "$antwort" in e|E|j|J) continue ;; *) die "netz-soll.yaml unverändert" ;; esac
    done
  fi

  install -m 0640 -o root -g "$ACCOUNT" "$tmp/netz-soll.yaml" "$file"
  # The hub's account may read the file and cross the directory; nothing else in it.
  setfacl -m "u:$user:r" "$file"
  setfacl -m "u:$user:x" "$CONF"
  echo "Prüfen (als $user):  /usr/bin/node $pruefer $file"
  echo "Der Hub liest die Fassung beim nächsten Start."
  exit 0
fi

editor "$file"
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
