#!/bin/sh
# EPIC-P110 (ADR-0117 §7, ADR-0173): rein lesender Abzug für das Netz-Cockpit — Dienste, Ports, Stempel,
# Dateisysteme, Logs, große Dateien. Läuft hinter command= in authorized_keys (Hosts ohne Hub) und lokal
# durch den Hub jedes Hosts. Das Skript nimmt keine Eingaben an: Der Hub wählt einen Namen aus einer
# geschlossenen Menge, was der Name tut, steht allein hier.
#   leer oder „abzug“  der laufende Abzug (Dienste, Ports, Stempel, Dateisysteme, Journal)
#   „nacht“            dazu die nächtlichen Reihen (Dateien, Modelle, SMART, Tailscale, Firewall)
#   „leserate“         Lesegeschwindigkeit der großen Dateien (Read Disturb, Kais Fund)
#   „fix <Kennung>“    ein Fix aus netz-fixes.sh daneben — nur die dort aufgeführten Kennungen
# Aufbau: „@@ <Abschnitt>“ leitet einen Abschnitt ein, die Zeilen darunter gehören dazu; Felder trennt „|“.
# „! <Meldung>“ in einem Abschnitt heißt: diese Quelle ist hier nicht lesbar — der Hub zeigt die Meldung,
# statt eine 0 zu behaupten.

# Hinter command= lautet $0 „~/ancientvoid-probe.sh“ — die Tilde steht dann wörtlich im Pfad.
_hier=$(dirname "$0")
case "$_hier" in '~'*) _hier="$HOME${_hier#\~}" ;; esac
NETZ_FIXES="${NETZ_FIXES:-$_hier/netz-fixes.sh}"
NETZ_STEMPEL="${NETZ_STEMPEL:-$HOME/.config/ancientvoid/netz-stempel}"
# Wo das Skript selbst nachschaut; `~/.config/ancientvoid/netz-orte` überschreibt die drei Zeilen
# suche=, log=, modelle= (je ein Pfad, Leerzeichen getrennt). Ohne Datei gelten die Vorgaben.
NETZ_ORTE="${NETZ_ORTE:-$HOME/.config/ancientvoid/netz-orte}"
NETZ_SUCHE="${NETZ_SUCHE:-/home /srv /mnt}"
NETZ_LOG="${NETZ_LOG:-/var/log}"
NETZ_MODELLE="${NETZ_MODELLE:-$HOME/.cache/huggingface/hub $HOME/.ollama/models}"
NETZ_MAX_UNITS="${NETZ_MAX_UNITS:-400}"
NETZ_MAX_ZEILEN="${NETZ_MAX_ZEILEN:-400}"
NETZ_LESE_MIB="${NETZ_LESE_MIB:-256}"

if [ -r "$NETZ_ORTE" ]; then
  while read -r name wert rest; do
    case "$name" in suche=) NETZ_SUCHE=$wert ;; log=) NETZ_LOG=$wert ;; modelle=) NETZ_MODELLE=$wert ;; esac
  done < "$NETZ_ORTE"
fi

# Ein Feld: kein | und kein Zeilenwechsel, sonst zerbricht die Zeile im Hub; leer wird „-“.
feld() {
  _f=$(printf '%s' "$1" | tr '|\n' '  ' | sed 's/^ *//;s/ *$//')
  [ -n "$_f" ] && printf '%s' "$_f" || printf -- -
}

meldung() {
  printf '! %s\n' "$(printf '%s' "$1" | head -n 1 | cut -c1-200)"
}

# Zeitstempel einer Datei in Sekunden; GNU date und BusyBox kennen -r.
zeit() { date -r "$1" +%s 2>/dev/null || printf -- -; }

# Liest Pfade (eine je Zeile) und schreibt „Bytes|Zeit|Pfad“, höchstens NETZ_MAX_ZEILEN Zeilen.
liste_dateien() {
  _n=0
  while IFS= read -r pfad; do
    [ -n "$pfad" ] || continue
    _n=$((_n + 1))
    [ "$_n" -le "$NETZ_MAX_ZEILEN" ] || { echo "! abgebrochen nach $NETZ_MAX_ZEILEN Zeilen"; break; }
    printf '%s|%s|%s\n' "$(groesse "$pfad")" "$(zeit "$pfad")" "$pfad"
  done
}

groesse() { du -sb "$1" 2>/dev/null | cut -f1 | head -n 1 | grep . || printf -- -; }

# Dienste eines Managements (System oder „--user“): Zustand, seit wann, Speicher und CPU je Unit.
# Die Zeit ist die monotone Uhr in Mikrosekunden — unabhängig von Sprache und Zeitzone des Hosts.
dienst_abschnitt() {
  _abschnitt=$1
  _verwaltung=$2
  echo "@@ $_abschnitt"
  if [ "$_verwaltung" = "--user" ]; then
    XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    export XDG_RUNTIME_DIR
    _systemctl="systemctl --user"
  else
    _systemctl="systemctl"
  fi
  if ! command -v systemctl >/dev/null 2>&1; then meldung "kein systemd"; return; fi
  if ! _liste=$($_systemctl list-units --type=service --state=running,failed --no-legend --plain --no-pager --full 2>&1); then meldung "$(printf '%s\n' "$_liste" | head -n 1)"; return; fi
  # Ein Aufruf für alle Units: show liefert je Unit einen Block aus Schlüssel=Zeile-Werten, eine Leerzeile zwischen den Blöcken.
  _einheiten=$(printf '%s\n' "$_liste" | awk 'NF > 0 { print $1 }' | sed -n "1,${NETZ_MAX_UNITS}p")
  [ "$(printf '%s\n' "$_liste" | awk 'NF > 0' | wc -l)" -le "$NETZ_MAX_UNITS" ] || echo "! abgebrochen nach $NETZ_MAX_UNITS Units"
  [ -n "$_einheiten" ] || return
  if ! _werte=$($_systemctl show $_einheiten --no-pager -p Id -p ActiveState -p SubState -p Description -p ActiveEnterTimestampMonotonic -p InactiveEnterTimestampMonotonic -p MemoryCurrent -p CPUUsageNSec 2>&1); then meldung "$(printf '%s\n' "$_werte" | head -n 1)"; return; fi
  printf '%s\n' "$_werte" | awk '
    function zeile() {
      if (w["Id"] != "") printf "%s|%s|%s|%s|%s|%s|%s|%s\n", w["Id"], w["ActiveState"], w["SubState"], w["Description"], w["ActiveEnterTimestampMonotonic"], w["InactiveEnterTimestampMonotonic"], w["MemoryCurrent"], w["CPUUsageNSec"]
      delete w
    }
    NF == 0 { zeile(); next }
    {
      i = index($0, "=")
      if (i == 0) next
      k = substr($0, 1, i - 1); v = substr($0, i + 1)
      gsub(/[|\t]/, " ", v); gsub(/^ +| +$/, "", v)
      w[k] = (v == "" || v == "[not set]" || v == "n/a" || v == "[n/a]") ? "-" : v
    }
    END { zeile() }'
}

auftrag="${SSH_ORIGINAL_COMMAND:-${1:-}}"
case "$auftrag" in
  ""|abzug) modus=abzug ;;
  nacht) modus=nacht ;;
  leserate) modus=leserate ;;
  "fix "*)
    kennung="${auftrag#fix }"
    if [ ! -r "$NETZ_FIXES" ]; then printf '! keine Fixes auf diesem Host\n' >&2; exit 3; fi
    . "$NETZ_FIXES"
    netz_fix "$kennung"
    exit $?
    ;;
  *)
    printf '! unbekannter Auftrag\n' >&2
    exit 2
    ;;
esac

echo "@@ netz-probe"
echo "version=1"
echo "modus=$modus"
echo "jetzt=$(date +%s)"
echo "uptime=$(cut -d. -f1 /proc/uptime 2>/dev/null || printf -- -)"

if [ "$modus" = leserate ]; then
  echo "@@ ssd/leserate"
  find $NETZ_MODELLE -xdev -type f \( -name '*.gguf' -o -name '*.safetensors' -o -name '*.bin' -o -name '*.pt' -o -name '*.pth' -o -name '*.onnx' -o -name '*.ckpt' \) -size +10G 2>/dev/null | head -n "$NETZ_MAX_ZEILEN" | while IFS= read -r datei; do
    # Direkt lesen, sonst misst man den Seitencache statt die SSD (Read Disturb zeigt sich erst auf der Platte).
    _rate=$(dd if="$datei" of=/dev/null bs=16M count=$(($NETZ_LESE_MIB / 16)) iflag=direct 2>&1 | awk '/copied/ { b=$1; for (i = 2; i <= NF; i++) if ($i == "s," && $(i - 1) ~ /^[0-9.]+$/) t = $(i - 1); if (t > 0) printf "%d\n", b / t }' | head -n 1)
    case "$_rate" in ''|*[!0-9]*) printf '!|%s\n' "$datei" ;; *) printf '%s|%s\n' "$_rate" "$datei" ;; esac
  done
  exit 0
fi

dienst_abschnitt dienste/unit ""
dienst_abschnitt dienste/user-unit --user

echo "@@ dienste/container"
if ! command -v docker >/dev/null 2>&1; then
  meldung "kein Docker"
else
  if _container=$(docker ps -a --no-trunc --format '{{.ID}}|{{.Names}}|{{.State}}|{{.CreatedAt}}|{{.Status}}' 2>&1 | head -n "$NETZ_MAX_ZEILEN"); then
    [ -n "$_container" ] && printf '%s\n' "$_container"
  else
    meldung "$(printf '%s\n' "$_container" | head -n 1)"
  fi
fi

echo "@@ ports"
if ! command -v ss >/dev/null 2>&1; then meldung "kein ss"; else ss -ltnuH 2>/dev/null | awk '{ print $1 "|" $5 }' | head -n "$NETZ_MAX_ZEILEN"; fi

echo "@@ dateisystem/inode"
df -Pi -x tmpfs -x devtmpfs -x squashfs -x overlay 2>/dev/null | awk 'NR > 1 && $1 != "efivarfs" { sub(/%$/, "", $5); print $6 "|" $5 "|" $3 "|" $2 }' | head -n "$NETZ_MAX_ZEILEN"

echo "@@ dateisystem/mdstat"
# Fehlt die Datei, hat der Host kein RAID-Subsystem — der Abschnitt bleibt leer.
[ -r /proc/mdstat ] && grep -v '^$' /proc/mdstat | head -n "$NETZ_MAX_ZEILEN"

if [ -r "$NETZ_STEMPEL" ]; then
  while read -r kennung pfad _rest; do
    case "$kennung" in ''|'#'*) continue ;; esac
    case "$kennung" in *[!A-Za-z0-9_.-]*) echo "@@ stempel/fehler"; meldung "ungültige Kennung: $kennung"; continue ;; esac
    [ -n "$pfad" ] || continue
    echo "@@ stempel/$kennung"
    if [ -e "$pfad" ]; then
      echo "zeit=$(zeit "$pfad")"
      head -c 200 "$pfad" 2>/dev/null | head -n 1
    else
      meldung "Datei nicht vorhanden: $pfad"
    fi
  done < "$NETZ_STEMPEL"
fi

echo "@@ logs/journal"
_journal=$(journalctl --disk-usage 2>&1 | head -n 1)
case "$_journal" in
  *insufficient\ permissions*|*No\ journal\ files*|'') meldung "keine Berechtigung für das Journal" ;;
  *"take up"*) printf 'groesse=%s\n' "$(printf '%s' "$_journal" | sed -n 's/.*take up \([0-9.,]*[KMG]\?\) .*/\1/p')" ;;
  *) meldung "$_journal" ;;
esac

[ "$modus" = nacht ] || exit 0

echo "@@ logs/dateien"
find $NETZ_LOG -xdev -type f -name '*.log' -size +1G 2>/dev/null | head -n "$NETZ_MAX_ZEILEN" | liste_dateien

echo "@@ dateien/tmp"
find /tmp -mindepth 1 -maxdepth 1 \( -name 'agent-*' -o -name '*-wt' \) -mtime +2 2>/dev/null | head -n "$NETZ_MAX_ZEILEN" | liste_dateien

echo "@@ dateien/bak"
find $NETZ_SUCHE -xdev \( -name '*.bak-*' -mtime +90 -o \( -name '*.tgz' -o -name '*.tar.gz' -o -name '*.tar' \) -size -1024c \) -type f 2>/dev/null | head -n "$NETZ_MAX_ZEILEN" | liste_dateien

echo "@@ ssd/datei"
find $NETZ_MODELLE -xdev -type f \( -name '*.gguf' -o -name '*.safetensors' -o -name '*.bin' -o -name '*.pt' -o -name '*.pth' -o -name '*.onnx' -o -name '*.ckpt' \) -size +10G 2>/dev/null | head -n "$NETZ_MAX_ZEILEN" | liste_dateien

for geraet in /sys/block/*; do
  name=${geraet#/sys/block/}
  case "$name" in loop*|zram*|ram*|dm-*|md*|sr*) continue ;; esac
  echo "@@ smart/$name"
  if ! command -v smartctl >/dev/null 2>&1; then meldung "kein smartctl"; continue; fi
  # Exit-Status von smartctl ist eine Bitmaske: 2 und 4 heißen nicht lesbar (kein Gerät, keine Rechte);
  # alles darüber meldet Zustände eines lesbaren Geräts und gehört in den Abzug.
  _smart=$(smartctl -H -A "/dev/$name" 2>&1)
  _code=$?
  if [ "$_code" -ne 0 ] && [ "$_code" -lt 8 ]; then
    meldung "keine Berechtigung für SMART"
  else
    printf '%s\n' "$_smart" | grep -E '^(SMART Health Status|SMART overall-health|Reallocated|Power_On_Hours|Temperature_Celsius|Airflow_Temperature|Wear_Leveling_Count|Media_Wearout|Total_LBAs_Written|Percentage Used|Critical Warning|Data Units Written|Available Spare|Percentage Used)' | head -n 30
  fi
done

echo "@@ netz/tailscale"
if ! command -v tailscale >/dev/null 2>&1; then meldung "kein Tailscale"; else
  _serve=$(tailscale serve status 2>&1) && printf '%s\n' "$_serve" | head -n "$NETZ_MAX_ZEILEN" || meldung "$(printf '%s\n' "$_serve" | head -n 1)"
  _serve=$(tailscale funnel status 2>&1) && printf '%s\n' "$_serve" | head -n "$NETZ_MAX_ZEILEN" || meldung "$(printf '%s\n' "$_serve" | head -n 1)"
fi

echo "@@ netz/ufw"
if ! command -v ufw >/dev/null 2>&1; then meldung "kein ufw"; else
  _ufw=$(ufw status 2>&1) && printf '%s\n' "$_ufw" | head -n "$NETZ_MAX_ZEILEN" || meldung "$(printf '%s\n' "$_ufw" | head -n 1)"
fi

echo "@@ dateisystem/fstab"
grep -v '^[[:space:]]*#' /etc/fstab 2>/dev/null | grep -v '^[[:space:]]*$' | head -n "$NETZ_MAX_ZEILEN"

echo "@@ dateisystem/mounts"
findmnt -rn -o TARGET,SOURCE,FSTYPE 2>/dev/null | head -n "$NETZ_MAX_ZEILEN"

echo "@@ cron/user"
if ! command -v crontab >/dev/null 2>&1; then meldung "kein crontab"; else
  _cron=$(crontab -l 2>&1) && printf '%s\n' "$_cron" | grep -v '^[[:space:]]*#' | grep -v '^[[:space:]]*$' | head -n "$NETZ_MAX_ZEILEN" || meldung "$(printf '%s\n' "$_cron" | head -n 1)"
fi
