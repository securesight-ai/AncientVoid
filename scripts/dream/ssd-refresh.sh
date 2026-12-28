#!/bin/sh
# EPIC-P110 T110.23 (Read Disturb, AC-P110-9): schreibt eine große, langsam lesende Datei neu, damit sie wieder
# auf frischen Zellen liegt. Aufruf: ssd-refresh.sh <datei>
#
# Kostet einmal die Dateigröße an Schreibvolumen und braucht so viel freien Platz. Das Original bleibt
# unangetastet, bis die Kopie Byte für Byte gleich ist; erst dann ersetzt sie es in einem Schritt.
# Exit 0 = neu geschrieben, 1 = gescheitert, 2 = Aufruf, 3 = bewusst nicht angefasst (Meldung nennt den Grund).
set -u
LC_ALL=C
export LC_ALL
PROC="${SSD_REFRESH_PROC:-/proc}"

ende() {
  _code=$1
  shift
  printf 'ssd-refresh: %s\n' "$*" >&2
  exit "$_code"
}

[ "$#" -eq 1 ] || ende 2 "Aufruf: ssd-refresh.sh <datei>"
# Ein Symlink (Hugging Face: snapshots/… → blobs/…) bleibt stehen; neu geschrieben wird sein Ziel.
datei=$(readlink -f -- "$1") || ende 2 "Datei nicht gefunden: $1"
[ -f "$datei" ] || ende 2 "keine gewöhnliche Datei: $1"
[ -r "$datei" ] || ende 3 "nicht lesbar: $datei"
# Umbenennen löste harte Verweise: die anderen Namen behielten die alten Zellen, der Platz wäre doppelt belegt.
[ "$(stat -c %h -- "$datei")" -eq 1 ] || ende 3 "mehrere harte Verweise: $datei"

# Offen oder in den Speicher eingeblendet (ein Modellserver hält seine Gewichte so)? Sichtbar sind ohne root
# nur die Prozesse des eigenen Nutzers.
in_benutzung() {
  # Je ein Aufruf über alle Prozesse: je Dateizeiger ein eigener Prozess bräuchte Sekunden.
  find "$PROC"/[0-9]*/fd -maxdepth 1 -type l -printf '%l\n' 2>/dev/null | grep -qxF -- "$datei" && return 0
  # In maps steht der Pfad am Zeilenende; ein längerer Nachbarname träfe auch — dann bleibt die Datei liegen.
  grep -qsF -- " $datei" "$PROC"/[0-9]*/maps
}
in_benutzung && ende 3 "in Benutzung: $datei"

groesse=$(stat -c %s -- "$datei") || ende 1 "Größe nicht lesbar: $datei"
frei=$(df -PB1 -- "$(dirname -- "$datei")" | awk 'NR == 2 { print $4 }')
# Zwanzigstel Reserve: ein volles Dateisystem stört alle anderen.
[ -n "$frei" ] && [ "$frei" -gt $((groesse + groesse / 20)) ] || ende 3 "zu wenig freier Platz: $groesse Bytes nötig, ${frei:-?} frei"

# Ganze Datei direkt von der Platte lesen: Bytes je Sekunde, oder „?“, wo das Dateisystem es nicht zulässt.
lesen() {
  _aus=$(dd if="$datei" of=/dev/null bs=16M iflag=direct 2>&1) || { echo "?"; return; }
  printf '%s\n' "$_aus" | awk '/ copied,/ { for (i = 2; i < NF; i++) if ($i ~ /^[0-9.]+$/ && $(i + 1) == "s," && $i > 0) { printf "%d\n", $1 / $i; gefunden = 1 } } END { if (!gefunden) print "?" }'
}

stand() { stat -c '%s %Y %i' -- "$datei"; }

vorher=$(lesen)
ausgang=$(stand)
kopie=$(mktemp -- "$datei.refresh.XXXXXX") || ende 1 "keine Arbeitsdatei neben $datei"
trap 'rm -f -- "$kopie"' EXIT
trap 'exit 1' HUP INT TERM

# --reflink=never ist der Kern: auf btrfs und XFS legte cp sonst nur einen zweiten Verweis auf dieselben Zellen an.
cp --reflink=never --sparse=never --preserve=all -- "$datei" "$kopie" || ende 1 "Kopie gescheitert: $datei"
cmp -s -- "$datei" "$kopie" || ende 1 "Kopie weicht ab, Original bleibt: $datei"
[ "$(stand)" = "$ausgang" ] || ende 3 "Datei hat sich währenddessen geändert: $datei"
in_benutzung && ende 3 "inzwischen in Benutzung: $datei"
sync -- "$kopie" || ende 1 "Kopie nicht auf der Platte: $datei"
mv -f -- "$kopie" "$datei" || ende 1 "Umbenennen gescheitert: $datei"

printf 'ssd-refresh: %s neu geschrieben (%s Bytes); Lesen vorher %s B/s, nachher %s B/s\n' "$datei" "$groesse" "$vorher" "$(lesen)"
