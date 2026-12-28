#!/bin/sh
# EPIC-P110 T110.11: die Fix-Allowlist für /tmp — löscht einen Arbeitsordner `agent-*` oder `*-wt`, der ohne
# Freigabe weg darf. Aufruf: tmp-aufraeumen.sh <ordner>
# Liegen bleibt alles, woran noch jemand arbeiten könnte: fremder Eigentümer, Änderung in den letzten zwei
# Tagen, ein Git-Repo oder Worktree darin, ein Prozess mit offener Datei oder Arbeitsverzeichnis darin.
# Vor dem Löschen steht die Liste des Inhalts in der Ausgabe (höchstens 200 Zeilen) — sie geht ins Protokoll.
# Exit 0 = gelöscht, 1 = gescheitert, 2 = Aufruf, 3 = bewusst nicht angefasst.
set -u
LC_ALL=C
export LC_ALL
PROC="${TRAUM_PROC:-/proc}"
TMP="${TRAUM_TMP:-/tmp}"

ende() {
  _code=$1
  shift
  printf 'tmp-aufraeumen: %s\n' "$*" >&2
  exit "$_code"
}

[ "$#" -eq 1 ] || ende 2 "Aufruf: tmp-aufraeumen.sh <ordner>"
ordner=$1
name=${ordner#"$TMP"/}
[ "$TMP/$name" = "$ordner" ] || ende 3 "nicht unter $TMP: $ordner"
case "$name" in
  */*|''|.|..) ende 3 "nicht direkt unter $TMP: $ordner" ;;
  agent-*|*-wt) ;;
  *) ende 3 "Name nicht auf der Allowlist: $ordner" ;;
esac
[ ! -L "$ordner" ] && [ -e "$ordner" ] || ende 3 "nicht vorhanden oder ein Verweis: $ordner"
[ "$(stat -c %u -- "$ordner")" = "$(id -u)" ] || ende 3 "gehört einem anderen Nutzer: $ordner"
jung=$(find "$ordner" -mmin -2880 -print -quit 2>&1) || ende 3 "nicht vollständig lesbar: $ordner"
[ -z "$jung" ] || ende 3 "in den letzten zwei Tagen geändert: $jung"
git=$(find "$ordner" -name .git -print -quit 2>&1) || ende 3 "nicht vollständig lesbar: $ordner"
[ -z "$git" ] || ende 3 "enthält ein Git-Repo oder einen Worktree: $git"
find "$PROC"/[0-9]*/fd "$PROC"/[0-9]*/cwd -maxdepth 1 -type l -printf '%l\n' 2>/dev/null |
  awk -v o="$ordner" '$0 == o || index($0, o "/") == 1 { gefunden = 1 } END { exit !gefunden }' && ende 3 "in Benutzung: $ordner"
grep -qsF -- " $ordner/" "$PROC"/[0-9]*/maps && ende 3 "in Benutzung: $ordner"
find "$ordner" -printf '%y %s %p\n' | head -n 200
rm -rf --one-file-system -- "$ordner" || ende 1 "Löschen gescheitert: $ordner"
printf 'tmp-aufraeumen: %s gelöscht\n' "$ordner"
