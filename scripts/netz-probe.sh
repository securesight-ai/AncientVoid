#!/bin/sh
# EPIC-P110 T110.3 (ADR-0117 §7, ADR-0173): rein lesender Abzug eines Hosts für das Netz-Cockpit — Dienste,
# Ports, Dateisysteme, RAID, Stempel, Journal. Das Skript liegt auf dem Host: hinter command= in
# authorized_keys (Hosts ohne Hub) und im Repo, wo der Hub es für seinen eigenen Host ausführt.
#
# Es nimmt keine Eingaben an: kein Argument, nichts von der Tastatur. Welche Reihe es liest, steht in
# NETZ_MODUS, und hinter command= steht der Wert fest in der Schlüsselzeile:
#   abzug (Standard)  Dienste, Ports, Dateisysteme, RAID, Stempel, Journal
#   nacht             die nächtlichen Reihen: große Dateien, SMART, Tailscale, Firewall, Mounts, Cron
#   leserate          Lesegeschwindigkeit großer Modell-Dateien (Read Disturb, Kais Fund)
# Geschrieben wird nichts: die Ausgabe geht allein auf die Standardausgabe.
#
# Aufbau: „@@ <Abschnitt>“ leitet einen Abschnitt ein, die Zeilen darunter gehören dazu; Felder trennt „|“.
# „! <Meldung>“ in einem Abschnitt heißt: diese Quelle ist hier nicht lesbar — der Hub zeigt die Meldung,
# statt eine 0 zu behaupten. Was find nicht lesen darf, fehlt in den Dateilisten; die Zahl steht als Meldung.
#
# Wo die Backups ihre Stempel hinterlassen, steht in ~/.config/ancientvoid/netz-stempel: je Zeile die Kennung
# des Backups und der Pfad seiner Stempel-Datei. Fehlt die Liste, meldet der Host schlicht keinen Stempel.

# Nur die Werkzeuge des Systems: was ein Nutzer-Pfad voranstellt, entscheidet nicht, was hier läuft.
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

# Englische Ausgabe und UTC: die Uhrzeiten von systemd und Docker liest der Hub in genau dieser Form.
LC_ALL=C
TZ=UTC
export LC_ALL TZ

NETZ_MODUS="${NETZ_MODUS:-abzug}"
NETZ_STEMPEL="${NETZ_STEMPEL:-$HOME/.config/ancientvoid/netz-stempel}"
NETZ_ORTE="${NETZ_ORTE:-$HOME/.config/ancientvoid/netz-orte}"
NETZ_SUCHE="${NETZ_SUCHE:-/home /srv /mnt}"
NETZ_LOG="${NETZ_LOG:-/var/log}"
NETZ_MODELLE="${NETZ_MODELLE:-$HOME/.cache/huggingface/hub $HOME/.ollama/models}"
NETZ_MAX_UNITS="${NETZ_MAX_UNITS:-400}"
NETZ_MAX_ZEILEN="${NETZ_MAX_ZEILEN:-400}"
NETZ_LESE_MIB="${NETZ_LESE_MIB:-256}"

# `netz-orte` überschreibt, wo gesucht wird: Zeilen „suche=<Pfade>“, „log=<Pfad>“, „modelle=<Pfade>“.
if [ -r "$NETZ_ORTE" ]; then
  while IFS= read -r zeile; do
    case "$zeile" in ''|'#'*) continue ;; esac
    name=${zeile%%=*}
    wert=${zeile#*=}
    case "$name" in
      suche) NETZ_SUCHE=$wert ;;
      log) NETZ_LOG=$wert ;;
      modelle) NETZ_MODELLE=$wert ;;
    esac
  done < "$NETZ_ORTE"
fi

# Ein Feld: kein | und kein Zeilenwechsel, sonst zerbricht die Zeile im Hub; leer wird „-“.
feld() {
  _feld=$(printf '%s' "$1" | tr '|\n' '  ' | sed 's/^ *//;s/ *$//')
  [ -n "$_feld" ] && printf '%s' "$_feld" || printf -- -
}

meldung() {
  printf '! %s\n' "$(printf '%s' "$1" | head -n 1 | cut -c1-200)"
}

# Letzte nichtleere Zeile einer Ausgabe: die Meldung eines gescheiterten Kommandos.
grund() {
  printf '%s\n' "$1" | grep -v '^[[:space:]]*$' | tail -n 1
}

# Ein lesendes Kommando: gelungen, stehen seine Zeilen (bis NETZ_MAX_ZEILEN) im Abschnitt; sonst die Meldung.
quelle() {
  _ausgabe=$("$@" 2>&1)
  _code=$?
  if [ "$_code" -eq 0 ]; then printf '%s\n' "$_ausgabe" | head -n "$NETZ_MAX_ZEILEN"
  else meldung "$(grund "$_ausgabe")"; fi
}

# Modell-Dateien: nach Endung oder Ablage, Größe ab 10 GiB — die logische Größe, nicht der Platz auf der Platte.
# Hugging Face und Ollama legen die Gewichte ohne Endung unter blobs/ ab; die Namen mit Endung sind dort nur
# Symlinks, die -type f nicht zählt.
modell_dateien() {
  find $NETZ_MODELLE -xdev -type f \( -path '*/blobs/*' -o -name '*.gguf' -o -name '*.safetensors' -o -name '*.bin' -o -name '*.pt' -o -name '*.pth' -o -name '*.onnx' -o -name '*.ckpt' \) -size +10737418239c "$@"
}

# Ein Suchlauf, getrennt in Pfade und Meldungen von find: was es nicht lesen durfte, zählt eine Meldung
# (höchstens 20 nennen den Pfad), und was es nicht gab, steht mit seiner Meldung — nie als Datei.
# Höchstens NETZ_MAX_ZEILEN Pfade.
suchlauf() {
  _gefunden=$("$@" 2>&1)
  _meldungen=$(printf '%s\n' "$_gefunden" | grep '^find: ')
  printf '%s\n' "$_meldungen" | grep -v 'Permission denied' | head -n 20 | sed 's/^find: /! /' | cut -c1-202
  _verweigert=$(printf '%s\n' "$_meldungen" | grep -c 'Permission denied')
  [ "$_verweigert" -eq 0 ] || meldung "$_verweigert Pfade ohne Leserecht"
  printf '%s\n' "$_gefunden" | grep -v '^find: ' | head -n "$NETZ_MAX_ZEILEN"
}

# Dateien suchen und als Liste ausgeben: „bytes|mtime|pfad“.
suche() {
  suchlauf "$@" | while IFS= read -r zeile; do
    case "$zeile" in
      '! '*) printf '%s\n' "$zeile" ;;
      '') ;;
      *) printf '%s|%s|%s\n' "$(stat -c %s "$zeile" 2>/dev/null || printf -- -)" "$(stat -c %Y "$zeile" 2>/dev/null || printf -- -)" "$zeile" ;;
    esac
  done
}

# Eine Datei lesen: „bytesProSekunde|bytes|mtime|atime|mount|Mount-Optionen|pfad“; konnte sie nicht lesen,
# „! Meldung|bytes|mtime|atime|pfad“. Die Optionen sagen, ob atime Lesevorgänge überhaupt aufzeichnet (noatime: nein).
leserate() {
  _stat=$(stat -c '%s|%Y|%X' "$1" 2>/dev/null || printf -- '--|--|--')
  [ -r "$1" ] || { printf '!|nicht lesbar|%s|%s\n' "$_stat" "$1"; return; }
  # Direkt lesen, am Seitencache vorbei: sonst misst man den Arbeitsspeicher statt die SSD. Vier Stichproben,
  # über die Datei verteilt, zusammen NETZ_LESE_MIB: ein gealterter Bereich muss nicht am Anfang liegen.
  _groesse=${_stat%%|*}
  case "$_groesse" in ''|*[!0-9]*) _groesse=0 ;; esac
  _bloecke=$((_groesse / 16777216))
  _je=$((NETZ_LESE_MIB / 64))
  [ "$_je" -ge 1 ] || _je=1
  _gelesen=$(for _viertel in 0 1 2 3; do
    dd if="$1" of=/dev/null bs=16M skip=$((_bloecke * _viertel / 4)) count="$_je" iflag=direct 2>&1 || exit 1
  done)
  _code=$?
  _rate=
  [ "$_code" -ne 0 ] || _rate=$(printf '%s\n' "$_gelesen" | awk '/ copied,/ { for (i = 2; i < NF; i++) if ($i ~ /^[0-9.]+$/ && $(i + 1) == "s,") { bytes += $1; sek += $i; break } } END { if (sek > 0) printf "%d\n", bytes / sek }')
  # Einhängepunkt und seine Optionen, „/ noatime,compress=zstd:1“ — ohne Leserecht des Pfads leer.
  _mount=$(findmnt -rn -o TARGET,OPTIONS -T "$1" 2>/dev/null | head -n 1)
  if [ -n "$_rate" ]; then printf '%s|%s|%s|%s\n' "$_rate" "$_stat" "$(feld "${_mount%% *}")" "${_mount#* }|$1"
  else printf '!|%s|%s|%s\n' "$(feld "$(grund "$_gelesen")")" "$_stat" "$1"; fi
}

# Dienste eines Managements: Zustand, seit wann, Speicher und Rechenzeit je Unit, in einem Aufruf.
# Die Zeiten nennt systemd als „Tue 2026-12-22 06:00:43 UTC“ (oben gesetzt), leer = nie eingetreten.
dienst_abschnitt() {
  _art=$1
  _systemctl=$2
  echo "@@ dienste/$_art"
  if ! command -v systemctl >/dev/null 2>&1; then meldung "kein systemd"; return; fi
  if ! _liste=$($_systemctl list-units --type=service --state=running,failed --no-legend --plain --no-pager --full 2>&1); then meldung "$(grund "$_liste")"; return; fi
  _einheiten=$(printf '%s\n' "$_liste" | awk 'NF > 0 { print $1 }')
  _anzahl=$(printf '%s\n' "$_einheiten" | grep -c .)
  [ "$_anzahl" -eq 0 ] && return
  [ "$_anzahl" -le "$NETZ_MAX_UNITS" ] || meldung "abgebrochen nach $NETZ_MAX_UNITS Units"
  _einheiten=$(printf '%s\n' "$_einheiten" | sed -n "1,${NETZ_MAX_UNITS}p")
  if ! _werte=$($_systemctl show $_einheiten --no-pager -p Id -p ActiveState -p Description -p ActiveEnterTimestamp -p InactiveEnterTimestamp -p MemoryCurrent -p CPUUsageNSec 2>&1); then meldung "$(grund "$_werte")"; return; fi
  # Ein Block je Unit: Schlüssel=Zeile-Werte, eine Leerzeile zwischen den Blöcken.
  printf '%s\n' "$_werte" | awk '
    function zeile() {
      if (w["Id"] != "") printf "%s|%s|%s|%s|%s|%s|%s\n", w["Id"], w["ActiveState"], w["Description"], w["ActiveEnterTimestamp"], w["InactiveEnterTimestamp"], w["MemoryCurrent"], w["CPUUsageNSec"]
      delete w
    }
    NF == 0 { zeile(); next }
    {
      i = index($0, "=")
      if (i == 0) next
      k = substr($0, 1, i - 1); v = substr($0, i + 1)
      gsub(/[|\t]/, " ", v); gsub(/^ +| +$/, "", v)
      w[k] = (v == "" || v == "n/a") ? "-" : v
    }
    END { zeile() }'
}

case "$NETZ_MODUS" in
  abzug|nacht|leserate) ;;
  *) printf '! unbekannte Reihe\n' >&2; exit 2 ;;
esac

echo "@@ netz-probe"
echo "version=1"
echo "modus=$NETZ_MODUS"
echo "jetzt=$(date +%s)"
echo "uptime=$(cut -d. -f1 /proc/uptime 2>/dev/null || printf -- -)"

if [ "$NETZ_MODUS" = leserate ]; then
  echo "@@ ssd/leserate"
  suchlauf modell_dateien | while IFS= read -r zeile; do
    case "$zeile" in
      '! '*) printf '%s\n' "$zeile" ;;
      '') ;;
      *) leserate "$zeile" ;;
    esac
  done
  exit 0
fi

dienst_abschnitt unit systemctl
XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export XDG_RUNTIME_DIR
dienst_abschnitt user-unit "systemctl --user"

echo "@@ dienste/container"
# Zustand und Zeiten je Container aus docker inspect; die Liste der Kennungen kommt von docker ps.
if ! command -v docker >/dev/null 2>&1; then meldung "kein Docker"
elif ! _container=$(docker ps -aq --no-trunc 2>&1); then meldung "$(grund "$_container")"
else
  _anzahl=$(printf '%s\n' "$_container" | grep -c .)
  [ "$_anzahl" -le "$NETZ_MAX_ZEILEN" ] || meldung "abgebrochen nach $NETZ_MAX_ZEILEN Containern"
  [ "$_anzahl" -eq 0 ] || quelle docker inspect --format '{{.Id}}|{{.Name}}|{{.State.Status}}|{{.Created}}|{{.State.StartedAt}}|{{.State.FinishedAt}}|{{.State.ExitCode}}' $(printf '%s\n' "$_container" | sed -n "1,${NETZ_MAX_ZEILEN}p")
fi

echo "@@ ports"
if ! command -v ss >/dev/null 2>&1; then meldung "kein ss"
else
  if _sockets=$(ss -ltnuHp 2>&1); then
    # Netid, Local Address:Port und was ohne root vom Prozess lesbar ist (users:(("name",pid=1,fd=3))).
    printf '%s\n' "$_sockets" | awk 'NR > 1 { p = ""; for (i = 7; i <= NF; i++) p = p (p == "" ? "" : " ") $i; print $1 "|" $5 "|" p }' | head -n "$NETZ_MAX_ZEILEN"
  else meldung "$(grund "$_sockets")"; fi
fi

echo "@@ dateisystem/inode"
if _df=$(df -Pi -x tmpfs -x devtmpfs -x squashfs -x overlay 2>&1); then
  # Von rechts gelesen: Einhängepunkt, Prozent, frei, benutzt, Inodes — so steht ein Gerätename, der länger
  # als 20 Zeichen ist und deshalb allein in einer Zeile, ohne Sonderregel.
  printf '%s\n' "$_df" | awk 'NR > 1 && $1 != "efivarfs" && NF >= 5 { sub(/%$/, "", $(NF - 1)); print $NF "|" $(NF - 1) "|" $(NF - 3) "|" $(NF - 4) }' | head -n "$NETZ_MAX_ZEILEN"
else meldung "$(grund "$_df")"; fi

echo "@@ dateisystem/mdstat"
# Fehlt die Datei, hat der Host kein RAID-Subsystem — der Abschnitt bleibt leer.
[ -r /proc/mdstat ] && grep -v '^$' /proc/mdstat | head -n "$NETZ_MAX_ZEILEN"

# Die Stempel-Liste auf dem Host: je Zeile „<kennung> <pfad>“, leer oder mit # beginnt ein Kommentar. Die Kennung
# ist der Name des Backups im Soll; die Zeit der Datei ist der letzte Erfolg, ihre Größe der Stand eines Dumps.
if [ -r "$NETZ_STEMPEL" ]; then
  while IFS= read -r zeile; do
    case "$zeile" in ''|'#'*) continue ;; esac
    kennung=${zeile%% *}
    pfad=${zeile#* }
    [ "$pfad" != "$zeile" ] || continue
    case "$kennung" in *[!A-Za-z0-9_.-]*) echo "@@ stempel/fehler"; meldung "ungültige Kennung: $kennung"; continue ;; esac
    echo "@@ stempel/$kennung"
    if [ -e "$pfad" ]; then
      _groesse=$(stat -c %s "$pfad" 2>/dev/null || printf -- -)
      echo "zeit=$(stat -c %Y "$pfad" 2>/dev/null || printf -- -)"
      echo "groesse=$_groesse"
      # Den Inhalt nur kleiner Dateien: ein Stempel trägt einen Hash oder Stand, ein Dump ist ein Archiv.
      [ "$_groesse" -le 1024 ] 2>/dev/null && head -c 200 "$pfad" 2>/dev/null | head -n 1
    else meldung "Datei nicht vorhanden: $pfad"; fi
  done < "$NETZ_STEMPEL"
fi

echo "@@ logs/journal"
_journal=$(journalctl --disk-usage 2>&1)
case "$_journal" in
  *take\ up*) printf 'groesse=%s\n' "$(printf '%s' "$_journal" | sed -n 's/.*take up \([0-9.,]*[KMG]\{0,1\}\) .*/\1/p')" ;;
  *) meldung "$(grund "$_journal")" ;;
esac

[ "$NETZ_MODUS" = nacht ] || exit 0

echo "@@ logs/dateien"
suche find $NETZ_LOG -xdev -type f -name '*.log' -size +1G

echo "@@ dateien/tmp"
suche find /tmp -mindepth 1 -maxdepth 1 \( -name 'agent-*' -o -name '*-wt' \) -mtime +2

echo "@@ dateien/bak"
suche find $NETZ_SUCHE -xdev \( -name '*.bak-*' -mtime +90 -o \( -name '*.tgz' -o -name '*.tar.gz' -o -name '*.tar' \) -size -1024c \) -type f

echo "@@ ssd/datei"
suche modell_dateien

for geraet in /sys/block/*; do
  name=${geraet#/sys/block/}
  case "$name" in loop*|zram*|ram*|dm-*|md*|sr*|fd*) continue ;; esac
  echo "@@ smart/$name"
  if ! command -v smartctl >/dev/null 2>&1; then meldung "kein smartctl"; continue; fi
  _smart=$(smartctl -H -A "/dev/$name" 2>&1)
  _code=$?
  # Der Exit-Status ist eine Bitmaske: 1, 2 und 4 heißen Aufruf oder Öffnen gescheitert; ab 8 meldet ein
  # gelesenes Gerät Befunde, und die gehören in den Abzug. Seriennummern liest die Reihe nicht.
  if [ "$_code" -ne 0 ] && [ "$_code" -lt 8 ]; then meldung "$(grund "$_smart")"
  else
    printf '%s\n' "$_smart" | grep -E '^(SMART Health Status|SMART overall-health|Device Model|Model Number|Model Family|Reallocated|Power_On_Hours|Temperature_Celsius|Airflow_Temperature|Wear_Leveling_Count|Media_Wearout|Total_LBAs_Written|Percentage Used|Critical Warning|Data Units Written|Available Spare)' | head -n 30
  fi
done

echo "@@ netz/tailscale"
if ! command -v tailscale >/dev/null 2>&1; then meldung "kein Tailscale"
else quelle tailscale serve status; quelle tailscale funnel status; fi

echo "@@ netz/ufw"
if ! command -v ufw >/dev/null 2>&1; then meldung "kein ufw"
else quelle ufw status; fi

echo "@@ dateisystem/fstab"
if [ -r /etc/fstab ]; then grep -v -e '^[[:space:]]*#' -e '^[[:space:]]*$' /etc/fstab | head -n "$NETZ_MAX_ZEILEN"
else meldung "keine lesbare /etc/fstab"; fi

echo "@@ dateisystem/mounts"
if ! command -v findmnt >/dev/null 2>&1; then meldung "kein findmnt"
else quelle findmnt -rn -o TARGET,SOURCE,FSTYPE; fi

# Fehlt die Datei wirklich? Was hinter einem Verzeichnis ohne Zugriff liegt, ist unbekannt, nicht fehlend.
fehlt() {
  [ ! -e "$1" ] || return 1
  _d=$(dirname -- "$1")
  while [ ! -e "$_d" ] && [ "$_d" != / ]; do _d=$(dirname -- "$_d"); done
  [ -x "$_d" ]
}

# Eingeschaltete Units und Timer eines Managements, die ins Leere zeigen: „art|name|was fehlt“.
fehlkonfig_units() {
  _ctl=$1
  _units=$($_ctl list-unit-files --type=service --type=timer --state=enabled --no-legend --no-pager 2>/dev/null) || return
  for _u in $(printf '%s\n' "$_units" | awk '$1 !~ /@\./ { print $1 }' | head -n "$NETZ_MAX_UNITS"); do
    case "$_u" in
      *.timer)
        _ziel=$($_ctl show "$_u" -p Unit --value 2>/dev/null)
        [ -n "$_ziel" ] || continue
        [ "$($_ctl show "$_ziel" -p LoadState --value 2>/dev/null)" != not-found ] || printf 'timer|%s|%s\n' "$_u" "$_ziel" ;;
      *)
        # „{ path=/usr/bin/x ; argv[]=… ; ignore_errors=no ; … }“ je ExecStart; geduldete Fehler zählen nicht.
        $_ctl show "$_u" -p ExecStart --value 2>/dev/null | sed -n 's/^{ path=\([^;]*[^; ]\) ;.*ignore_errors=no .*/\1/p' | while IFS= read -r _p; do
          case "$_p" in /*) ! fehlt "$_p" || printf 'unit|%s|%s\n' "$_u" "$(feld "$_p")" ;; esac
        done ;;
    esac
  done
}

# Cron-Zeilen, deren Kommando mit einem Pfad beginnt, den es nicht gibt.
fehlkonfig_cron() {
  crontab -l 2>/dev/null | while IFS= read -r _z; do
    case "$_z" in
      ''|'#'*) continue ;;
      '@'*) _felder=1 ;;
      [0-9*]*) _felder=5 ;;
      *) continue ;;
    esac
    _p=$(printf '%s\n' "$_z" | awk -v n="$_felder" '{ print $(n + 1) }')
    case "$_p" in /*) ! fehlt "$_p" || printf 'cron|%s|%s\n' "$(feld "$_z")" "$(feld "$_p")" ;; esac
  done
}

echo "@@ fehlkonfig"
if command -v systemctl >/dev/null 2>&1; then
  fehlkonfig_units systemctl
  fehlkonfig_units "systemctl --user"
fi
! command -v crontab >/dev/null 2>&1 || fehlkonfig_cron

echo "@@ cron/user"
if ! command -v crontab >/dev/null 2>&1; then meldung "kein crontab"
else quelle crontab -l; fi
