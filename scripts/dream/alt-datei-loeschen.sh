#!/bin/sh
# EPIC-P110 T110.11: löscht eine alte Sicherungskopie oder ein leeres Archiv — nur, wenn die Datei noch genau
# die ist, für die die Freigabe erteilt wurde. Aufruf: alt-datei-loeschen.sh <datei> <bytes> <mtime in s>
# Exit 0 = gelöscht, 1 = gescheitert, 2 = Aufruf, 3 = bewusst nicht angefasst.
set -u
LC_ALL=C
export LC_ALL
PROC="${TRAUM_PROC:-/proc}"

ende() {
  _code=$1
  shift
  printf 'alt-datei-loeschen: %s\n' "$*" >&2
  exit "$_code"
}

[ "$#" -eq 3 ] || ende 2 "Aufruf: alt-datei-loeschen.sh <datei> <bytes> <mtime>"
datei=$1
case "$datei" in /*) ;; *) ende 2 "kein absoluter Pfad: $datei" ;; esac
[ -f "$datei" ] && [ ! -L "$datei" ] || ende 3 "keine gewöhnliche Datei (mehr): $datei"
case "${datei##*/}" in
  *.bak-*) ;;
  *.tgz|*.tar.gz|*.tar) [ "$(stat -c %s -- "$datei")" -lt 1024 ] || ende 3 "Archiv ist nicht leer: $datei" ;;
  *) ende 3 "keine Sicherungskopie und kein Archiv: $datei" ;;
esac
[ "$(stat -c '%s %Y' -- "$datei")" = "$2 $3" ] || ende 3 "seit dem Prüflauf geändert: $datei"
find "$PROC"/[0-9]*/fd -maxdepth 1 -type l -printf '%l\n' 2>/dev/null | grep -qxF -- "$datei" && ende 3 "in Benutzung: $datei"
rm -f -- "$datei" || ende 1 "Löschen gescheitert: $datei"
printf 'alt-datei-loeschen: %s gelöscht (%s Bytes)\n' "$datei" "$2"
