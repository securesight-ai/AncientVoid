#!/bin/sh
# EPIC-P124 T124.3 (ADR-0166): sets up the entry origin in one step — the page where a person at a
# device adds an access without a terminal. Run by install.sh --entry <host:port> --hub <https-origin>.
#
# One device CA signs the server's certificate and the device's certificate. Nothing here is ever
# replaced: a second run keeps CA, server certificate and device certificate unless --reset-device.
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

CONF=/etc/ancientvoid-broker
DIR=$CONF/entry
ACCOUNT=av-broker
UNIT=/etc/systemd/system/ancientvoid-enrollment.service
DAYS=3650

die() { echo "entry: $*" >&2; exit 1; }

entry=""
hub=""
reset=0
service=1
sendTo=""
user=""
check=0
while [ $# -gt 0 ]; do
  case "$1" in
    --check) check=1; shift ;;
    --entry) [ $# -ge 2 ] || die "--entry braucht <host:port>"; entry=$2; shift 2 ;;
    --hub) [ $# -ge 2 ] || die "--hub braucht <https-origin>"; hub=$2; shift 2 ;;
    --reset-device) reset=1; shift ;;
    --no-service) service=0; shift ;;
    --an) [ $# -ge 2 ] || die "--an braucht den Namen eines Geräts im Tailscale-Netz"; sendTo=$2; shift 2 ;;
    --user) [ $# -ge 2 ] || die "--user braucht einen Kontonamen"; user=$2; shift 2 ;;
    *) die "unbekannte Option $1 (--entry <host:port>, --hub <https-origin>, [--reset-device], [--an <gerät>], [--no-service])" ;;
  esac
done

# Everything is checked before anything is changed. install.sh asks for the arguments alone (--check).
[ "$(id -u)" = 0 ] || die "braucht root"
[ -n "$entry" ] && [ -n "$hub" ] || die "--entry <host:port> und --hub <https-origin> fehlen"
command -v openssl >/dev/null || die "openssl fehlt"
# --entry and --hub may each name several origins, comma-separated and paired by position: one pair
# per network the devices come from. The server certificate names every entry host.
hosts=""
san=""
entries=""
restHub=$hub
restEntry=$entry
while :; do
  one=${restEntry%%,*}
  oneHub=${restHub%%,*}
  host=${one%:*}
  port=${one##*:}
  case "$port" in ''|*[!0-9]*) die "--entry hat die Form <host>:<port>, etwa hub.example.org:8443" ;; esac
  [ "$port" -ge 1024 ] && [ "$port" -le 65535 ] || die "der Port ab --entry liegt nicht zwischen 1024 und 65535"
  case "$host" in
    \[*\]) name=${host#[}; name=${name%]} ;;
    *) name=$host ;;
  esac
  case "$name" in
    ''|*[!A-Za-z0-9.:-]*) die "--entry hat die Form <host>:<port>, etwa hub.example.org:8443" ;;
  esac
  case "$oneHub" in
    https://*[!A-Za-z0-9.:-]*|https://) die "--hub ist eine HTTPS-Origin ohne Pfad, etwa https://hub.example.org" ;;
    https://*) ;;
    *) die "--hub ist eine HTTPS-Origin ohne Pfad, etwa https://hub.example.org" ;;
  esac
  case ",$hub," in *",https://$one,"*) die "die Eingabe-Origin muss eine eigene Origin sein, nicht die des Hubs" ;; esac
  case "$host" in
    \[*) alt="IP:$name" ;;
    *[!0-9.]*) alt="DNS:$host" ;;
    *) alt="IP:$host" ;;
  esac
  case ",$san," in *",$alt,"*) ;; *) san=${san:+$san,}$alt; hosts=${hosts:+$hosts,}$host ;; esac
  entries=${entries:+$entries,}https://$one
  case "$restEntry/$restHub" in
    *,*/*,*) restEntry=${restEntry#*,}; restHub=${restHub#*,} ;;
    *,*|*/*,*) die "--entry und --hub brauchen gleich viele Werte, mit Komma getrennt" ;;
    *) break ;;
  esac
done
if [ -n "$sendTo" ]; then command -v tailscale >/dev/null || die "tailscale fehlt: Dateien selbst aufs Gerät bringen, ohne --an"; fi
if [ "$check" = 1 ]; then exit 0; fi
[ -d "$CONF" ] || die "$CONF fehlt: erst install.sh ohne --entry ausführen"
id "$ACCOUNT" >/dev/null 2>&1 || die "Konto $ACCOUNT gibt es nicht: erst install.sh ohne --entry ausführen"
if [ "$service" = 1 ]; then command -v systemctl >/dev/null || die "systemctl fehlt: --no-service angeben"; fi

if [ "$reset" = 1 ]; then
  rm -f "$DIR/ca.key" "$DIR/ca.pem" "$DIR/ca.crt" "$DIR/ca.srl" "$DIR/server.key" "$DIR/server.pem" "$DIR/device.p12" "$DIR/device.pass" "$DIR/server.host"
fi
umask 077
install -d -m 0750 -o root -g "$ACCOUNT" "$DIR"
cd "$DIR"
if [ ! -e ca.pem ]; then
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ca.key
  openssl req -x509 -new -sha256 -days "$DAYS" -key ca.key -subj "/CN=AncientVoid Zugang Geraete-CA" \
    -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign -out ca.pem
fi
# The same certificate for the phone: Android offers no .pem file when a CA is installed.
[ -e ca.crt ] || openssl x509 -in ca.pem -outform der -out ca.crt
# The server's certificate carries the hosts of --entry: other hosts get another certificate.
if [ "$(cat server.host 2>/dev/null)" != "$hosts" ]; then rm -f server.key server.pem; fi
printf '%s\n' "$hosts" > server.host
if [ ! -e server.pem ]; then
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
  openssl req -new -sha256 -key server.key -subj "/CN=${hosts%%,*}" -out server.csr
  {
    printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n'
    printf 'subjectAltName=%s\n' "$san"
  } > server.ext
  openssl x509 -req -sha256 -days "$DAYS" -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -extfile server.ext -out server.pem
  rm -f server.csr server.ext
fi
if [ ! -e device.p12 ]; then
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out device.key
  openssl req -new -sha256 -key device.key -subj "/CN=AncientVoid Geraet" -out device.csr
  printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n' > device.ext
  openssl x509 -req -sha256 -days "$DAYS" -in device.csr -CA ca.pem -CAkey ca.key -CAcreateserial -extfile device.ext -out device.crt
  openssl rand -hex 8 > device.pass
  # Older Android and iOS open only the legacy encryption of a .p12; where OpenSSL cannot write it, the default does.
  openssl pkcs12 -export -legacy -inkey device.key -in device.crt -name "AncientVoid Zugang" -passout "file:$DIR/device.pass" -out device.p12 2>/dev/null \
    || openssl pkcs12 -export -inkey device.key -in device.crt -name "AncientVoid Zugang" -passout "file:$DIR/device.pass" -out device.p12
  rm -f device.key device.crt device.csr device.ext
fi
chown root:root ca.key device.p12 device.pass server.host
chmod 0600 ca.key device.p12 device.pass server.host
chown root:"$ACCOUNT" ca.pem server.key server.pem
chmod 0640 ca.pem server.key server.pem
# The entry service writes values and device rules there; its account alone may.
install -d -o "$ACCOUNT" -g "$ACCOUNT" -m 0700 "$CONF/mobile"

umask 027
printf 'AV_ENTRY_ORIGIN=%s\nAV_HUB_ORIGIN=%s\n' "$entries" "$hub" > entry.conf.tmp
chown root:"$ACCOUNT" entry.conf.tmp
chmod 0640 entry.conf.tmp
mv -f entry.conf.tmp "$CONF/entry.conf"

if [ "$service" = 1 ]; then
  # Restart, not just start: after --reset-device the running service still holds the old certificates.
  systemctl daemon-reload
  systemctl enable --quiet --now ancientvoid-unlock.socket
  systemctl enable --quiet ancientvoid-enrollment.service
  systemctl restart ancientvoid-enrollment.service
  sleep 1
  systemctl is-active --quiet ancientvoid-enrollment.service || die "Eingabedienst läuft nicht: journalctl -u ancientvoid-enrollment.service"
fi
if [ -n "$sendTo" ]; then
  tailscale file cp "$DIR/ca.crt" "$DIR/device.p12" "$DIR/device.pass" "$sendTo:" || die "Dateien nicht an $sendTo geschickt: tailscale status zeigt den Namen des Geräts"
fi

echo "entry: Eingabe-Origin eingerichtet: $entries"
echo "  Am Handy (einmalig), unter $DIR:"
echo "    ca.crt        als Zertifikatsinstanz (CA) installieren (am Rechner: ca.pem)"
echo "    device.p12    als „VPN- und App-Nutzerzertifikat“ installieren, Passwort: $(cat device.pass)"
if [ -n "$sendTo" ]; then echo "  Die drei Dateien sind unter „Downloads“ in Tailscale auf $sendTo."; fi
if [ "$reset" = 1 ]; then echo "  Alte Geräte-Zertifikate gelten nicht mehr: auch ca.crt auf den Geräten neu installieren."; fi
if [ -n "$user" ]; then
  echo "  Prüfen (ohne sudo, als $user):  /usr/local/lib/ancientvoid-broker/install/verify.sh"
fi
