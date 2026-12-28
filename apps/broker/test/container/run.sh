#!/bin/sh
# Runs as root inside a throwaway container (scripts/test-broker-container.sh).
set -eu

fail() { echo "CONTAINER FAIL: $*" >&2; [ -f /tmp/broker.log ] && cat /tmp/broker.log >&2; exit 1; }
step() { echo "== $*"; }
state() { ls -d /etc/ancientvoid-broker /etc/sudoers.d/ancientvoid-broker /usr/local/lib/ancientvoid-broker /usr/local/bin/av-zugang /etc/systemd/system/ancientvoid-broker.service /etc/systemd/system/ancientvoid-unlock.socket /etc/systemd/system/ancientvoid-unlock@.service 2>/dev/null || true; getent passwd av-broker || true; getent group av-broker || true; }

step "packages"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -qq -y --no-install-recommends acl curl openssl openssh-client openssh-server sudo postgresql-client procps rsync >/dev/null
ln -sf "$(command -v node)" /usr/bin/node
useradd --create-home --shell /bin/sh agent
useradd --create-home --shell /bin/sh other
uid=$(id -u agent)
mkdir -p /opt/src/apps
cp -r /mnt/broker /opt/src/apps/broker
chown -R root:root /opt/src
chmod -R go-w /opt/src
SRC=/opt/src/apps/broker
CONF=/etc/ancientvoid-broker
LIB=/usr/local/lib/ancientvoid-broker
SECRET=Hagebutte-5501

step "install refuses a source the agent can write"
cp -r /mnt/broker /home/agent/broker
chown -R agent:agent /home/agent/broker
if /home/agent/broker/install/install.sh --user agent --no-service 2>/tmp/refused; then fail "installed from a writable source"; fi
grep -q "nicht allein von root" /tmp/refused || fail "wrong refusal: $(cat /tmp/refused)"
[ -z "$(state)" ] || fail "a refused install left traces"

step "install, twice; the second run keeps the values"
"$SRC/install/install.sh" --user agent --no-service >/dev/null
echo "TEST=$SECRET" >> "$CONF/secrets.env"
"$SRC/install/install.sh" --user agent --no-service
grep -q "$SECRET" "$CONF/secrets.env" || fail "values were overwritten"
agent() { runuser -u agent -- "$@"; }

step "EPIC-P110 T110.6: the Netz-Cockpit's target file — created once, read by the hub's account alone, taken only when the hub's check says yes"
[ -f "$CONF/netz-soll.yaml" ] || fail "netz-soll.yaml not created"
grep -q "leeres Gerüst" "$CONF/netz-soll.yaml" || fail "not the skeleton: $(cat "$CONF/netz-soll.yaml")"
[ "$(stat -c '%U:%G %a' "$CONF/netz-soll.yaml")" = "root:av-broker 640" ] || fail "owner/mode: $(stat -c '%U:%G %a' "$CONF/netz-soll.yaml")"
agent cat "$CONF/netz-soll.yaml" >/dev/null || fail "the hub's account cannot read netz-soll.yaml"
if runuser -u other -- cat "$CONF/netz-soll.yaml" >/dev/null 2>&1; then fail "another account read netz-soll.yaml"; fi
if agent cat "$CONF/secrets.env" >/dev/null 2>&1; then fail "the hub's account read secrets.env through the directory's ACL"; fi
if agent ls "$CONF" >/dev/null 2>&1; then fail "the hub's account can list the broker's directory"; fi
[ ! -e "$CONF/netz-pruefer" ] || fail "a pruefer was recorded without --checkout and without a hub unit"
# Without a pruefer the edit refuses before any editor runs.
if "$LIB/install/edit.sh" netz >/tmp/edit.out 2>&1; then fail "edited without a pruefer"; fi
grep -q "kein Prüfer eingetragen" /tmp/edit.out || fail "edit said: $(cat /tmp/edit.out)"
# The check runs as the hub's account through node; a stand-in that refuses: the editor's version never takes the place.
printf 'process.exit(1);\n' > /tmp/pruefer-nein.mjs
printf '#!/bin/sh\nprintf "stand: x\\n" > "$1"\n' > /tmp/editor-schlecht.sh
chmod 0755 /tmp/editor-schlecht.sh
printf '%s\n' /tmp/pruefer-nein.mjs > "$CONF/netz-pruefer"
before=$(cksum < "$CONF/netz-soll.yaml")
if printf 'a\n' | AV_ZUGANG_EDITOR=/tmp/editor-schlecht.sh "$LIB/install/edit.sh" netz >/tmp/edit.out 2>&1; then fail "an invalid version took the place"; fi
grep -q "unverändert" /tmp/edit.out || fail "edit said: $(cat /tmp/edit.out)"
[ "$before" = "$(cksum < "$CONF/netz-soll.yaml")" ] || fail "the file changed"
# A stand-in that accepts, and says as which account it ran: the version takes the place, with owner, mode and access intact.
printf 'import { writeFileSync } from "node:fs";\nimport { userInfo } from "node:os";\nwriteFileSync("/tmp/pruefer-als.txt", `ran as ${userInfo().username}`);\n' > /tmp/pruefer-ja.mjs
printf '#!/bin/sh\nprintf "stand: 2026-12-28\\nquelle: test\\nhosts: [{id: h, label: H}]\\nservices: []\\nbackups: []\\ndataStores: []\\n" > "$1"\n' > /tmp/editor-gut.sh
chmod 0755 /tmp/editor-gut.sh
printf '%s\n' /tmp/pruefer-ja.mjs > "$CONF/netz-pruefer"
AV_ZUGANG_EDITOR=/tmp/editor-gut.sh "$LIB/install/edit.sh" netz >/tmp/edit.out 2>&1 || fail "a valid version was refused: $(cat /tmp/edit.out)"
grep -q "quelle: test" "$CONF/netz-soll.yaml" || fail "the valid version did not take the place"
[ "$(stat -c '%U:%G %a' "$CONF/netz-soll.yaml")" = "root:av-broker 640" ] || fail "owner/mode after the edit: $(stat -c '%U:%G %a' "$CONF/netz-soll.yaml")"
agent cat "$CONF/netz-soll.yaml" >/dev/null || fail "the hub's account cannot read the new version"
if runuser -u other -- cat "$CONF/netz-soll.yaml" >/dev/null 2>&1; then fail "another account read the new version"; fi
[ "$(cat /tmp/pruefer-als.txt)" = "ran as agent" ] || fail "the check ran as: $(cat /tmp/pruefer-als.txt)"
[ -z "$(ls -d /run/ancientvoid-broker-netz.* 2>/dev/null)" ] || fail "the copy stayed in /run"
# A later install keeps the file and its access; the account's own copy is not taken any more.
cp "$CONF/netz-soll.yaml" /tmp/netz-soll.vor
"$SRC/install/install.sh" --user agent --no-service >/dev/null
cmp -s /tmp/netz-soll.vor "$CONF/netz-soll.yaml" || fail "an update overwrote netz-soll.yaml"
agent cat "$CONF/netz-soll.yaml" >/dev/null || fail "the hub's account cannot read netz-soll.yaml after an update"
# --checkout names where the check lives; a folder without it is refused before anything changes.
if "$SRC/install/install.sh" --user agent --no-service --checkout /tmp >/tmp/refused 2>&1; then fail "accepted a checkout without the check"; fi
grep -q "hat kein scripts/netz-soll-pruefen.ts" /tmp/refused || fail "wrong refusal: $(cat /tmp/refused)"
# A finished version as the argument: the same check, no editor.
printf 'stand: neu\n' > /tmp/fertig-schlecht.yaml
printf 'stand: 2026-12-28\nquelle: fertig\nhosts: [{id: h, label: H}]\nservices: []\nbackups: []\ndataStores: []\n' > /tmp/fertig-gut.yaml
printf '%s\n' /tmp/pruefer-nein.mjs > "$CONF/netz-pruefer"
before=$(cksum < "$CONF/netz-soll.yaml")
if "$LIB/install/edit.sh" netz /tmp/fertig-schlecht.yaml >/tmp/edit.out 2>&1; then fail "a finished version took the place without the check's yes"; fi
[ "$before" = "$(cksum < "$CONF/netz-soll.yaml")" ] || fail "the file changed after a refused version"
printf '%s\n' /tmp/pruefer-ja.mjs > "$CONF/netz-pruefer"
"$LIB/install/edit.sh" netz /tmp/fertig-gut.yaml >/dev/null 2>&1 || fail "a finished valid version was refused"
grep -q "quelle: fertig" "$CONF/netz-soll.yaml" || fail "the finished version did not take the place"
if "$LIB/install/edit.sh" netz /tmp/a /tmp/b >/tmp/edit.out 2>&1; then fail "two files accepted"; fi
[ -z "$(ls -d /run/ancientvoid-broker-netz.* 2>/dev/null)" ] || fail "the copy stayed in /run"

# What the unit does, without systemd. systemd applies RuntimeDirectoryMode
# before every command of the unit, so again after ExecStartPre.
mode=$(sed -n 's/^RuntimeDirectoryMode=//p' /etc/systemd/system/ancientvoid-broker.service)
start_broker() {
  rm -rf /run/ancientvoid-broker
  install -d -m "$mode" -o av-broker -g av-broker /run/ancientvoid-broker
  setfacl -m "u:$uid:x" -m "d:u:$uid:rw" /run/ancientvoid-broker
  chmod "$mode" /run/ancientvoid-broker
  (umask 077; exec setpriv --reuid=av-broker --regid=av-broker --init-groups env -i /usr/bin/node "$LIB/src/main.ts" --config "$CONF" --run /run/ancientvoid-broker --allow-uid "$uid") >/tmp/broker.log 2>&1 &
  i=0
  until grep -q ready /tmp/broker.log; do
    i=$((i + 1)); [ "$i" -lt 100 ] || fail "broker did not start"; sleep 0.1
  done
}
start_broker

step "AC-P97-7: the agent's account gets nothing"
agent "$LIB/install/verify.sh" || fail "verify failed"
listing=$(agent av-zugang list) || fail "list failed"
echo "$listing" | grep -q "Namen: *TEST" || fail "name missing: $listing"
echo "$listing" | grep -q "$SECRET" && fail "value in the listing"
if runuser -u other -- av-zugang list >/dev/null 2>&1; then fail "another account reached the broker"; fi

step "AC-P97-8: SSH with a key and with a password, an API with a key"
PASSWORD=Vogelkirsche-8830
APIKEY=sk-Zibarte-2274
useradd --create-home --shell /bin/sh remote
echo "remote:$PASSWORD" | chpasswd
mkdir -p /run/sshd
ssh-keygen -A >/dev/null
/usr/sbin/sshd -p 2222 -o ListenAddress=127.0.0.1 -o PasswordAuthentication=yes
ssh-keygen -q -t ed25519 -N "" -f "$CONF/keys/kiste"
install -d -m 0700 -o remote -g remote /home/remote/.ssh
install -m 0600 -o remote -g remote "$CONF/keys/kiste.pub" /home/remote/.ssh/authorized_keys
ssh-keyscan -p 2222 127.0.0.1 2>/dev/null > "$CONF/known_hosts"
printf 'KISTE_PW=%s\nDIENST_KEY=%s\n' "$PASSWORD" "$APIKEY" >> "$CONF/secrets.env"
cat > "$CONF/rules.json" <<'JSON'
{
  "ssh": {
    "kiste": { "host": "127.0.0.1", "port": 2222, "user": "remote", "key": "keys/kiste" },
    "kiste-pw": { "host": "127.0.0.1", "port": 2222, "user": "remote", "secret": "KISTE_PW" }
  },
  "http": { "dienst": { "port": 17390, "upstream": "http://127.0.0.1:19000", "secret": "DIENST_KEY" } }
}
JSON
# What install does for files added by hand.
"$SRC/install/install.sh" --user agent --no-service >/dev/null
cat > /tmp/upstream.mjs <<'JS'
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
createServer((req, res) => {
  appendFileSync("/tmp/upstream.log", `${req.url} ${req.headers.authorization}\n`);
  res.end(`you sent ${req.headers.authorization}`);
}).listen(19000, "127.0.0.1");
JS
/usr/bin/node /tmp/upstream.mjs &
sleep 1
[ "$(agent av-zugang ssh kiste id -un)" = remote ] || fail "ssh with a key"
[ "$(agent av-zugang ssh kiste-pw id -un)" = remote ] || fail "ssh with a password"
[ "$(printf 'echo aus-dem-skript\n' | agent av-zugang ssh kiste-pw sh)" = aus-dem-skript ] || fail "piped script"
runuser -u remote -- git init -q --bare /home/remote/repo.git
agent sh -c 'cd /home/agent && GIT_SSH_COMMAND="av-zugang ssh" git clone -q kiste:repo.git klon && cd klon && git -c user.name=a -c user.email=a@example.org commit -q --allow-empty -m eins && GIT_SSH_COMMAND="av-zugang ssh" git push -q origin HEAD' || fail "git over av-zugang"
runuser -u remote -- git -C /home/remote/repo.git log --oneline | grep -q eins || fail "push did not arrive"
agent sh -c 'cd /home/agent && mkdir -p quelle && echo abgeglichen > quelle/datei && rsync -a -e "av-zugang ssh" quelle/ kiste:ziel/' || fail "rsync over av-zugang"
grep -q abgeglichen /home/remote/ziel/datei || fail "rsync did not arrive"
url=$(agent av-zugang url dienst)
answer=$(agent /usr/bin/node -e "fetch('$url/v1/x').then(async (r) => console.log(await r.text()))")
[ "$answer" = "you sent Bearer ***DIENST_KEY***" ] || fail "api answer: $answer"
grep -q "/v1/x Bearer $APIKEY" /tmp/upstream.log || fail "the target did not get the key"
if runuser -u other -- /usr/bin/node -e "fetch('$url/v1/y').then(() => process.exit(0), () => process.exit(1))"; then fail "another account used the API port"; fi
if grep -q "/v1/y" /tmp/upstream.log; then fail "another account reached the target"; fi
agent av-zugang list | grep -Eq "$PASSWORD|$APIKEY" && fail "value in the listing"
agent "$LIB/install/verify.sh" >/dev/null || fail "verify failed with rules in place"
grep -Eq "$PASSWORD|$APIKEY" /tmp/broker.log && fail "value in the log"

step "EPIC-P124 (ADR-0166, T124.3): one command sets up the entry origin; only a device with a certificate gets in"
setup() { "$SRC/install/install.sh" --user agent --no-service --entry localhost:8443 --hub https://hub.example.org "$@"; }
# What is refused leaves nothing behind.
for args in "--entry localhost:80 --hub https://hub.example.org" "--entry localhost:8443 --hub http://hub.example.org" \
  "--entry localhost:8443 --hub https://localhost:8443" "--entry kein:host --hub https://hub.example.org" \
  "--entry localhost:8443" "--reset-device" "--entry localhost:8443 --hub https://hub.example.org --an handy"; do
  # shellcheck disable=SC2086
  if "$SRC/install/install.sh" --user agent --no-service $args >/tmp/refused 2>&1; then fail "accepted: $args"; fi
done
[ ! -e "$CONF/entry" ] && [ ! -e "$CONF/entry.conf" ] && [ ! -d "$CONF/mobile" ] || fail "a refused setup left traces"
setup > /tmp/entry-setup.out
grep -q "entry: Eingabe-Origin eingerichtet: https://localhost:8443" /tmp/entry-setup.out || fail "setup said: $(cat /tmp/entry-setup.out)"
# Only root holds the CA key and the device's certificate; the broker's account reads what its service needs.
for file in "ca.key root root 600" "device.p12 root root 600" "device.pass root root 600" "ca.pem root av-broker 640" "server.key root av-broker 640" "server.pem root av-broker 640"; do
  set -- $file
  [ "$(stat -c '%U:%G %a' "$CONF/entry/$1")" = "$2:$3 $4" ] || fail "$1: $(stat -c '%U:%G %a' "$CONF/entry/$1")"
done
[ "$(stat -c '%U:%G %a' "$CONF/entry.conf")" = "root:av-broker 640" ] || fail "entry.conf: $(stat -c '%U:%G %a' "$CONF/entry.conf")"
[ "$(cat "$CONF/entry.conf")" = "AV_ENTRY_ORIGIN=https://localhost:8443
AV_HUB_ORIGIN=https://hub.example.org" ] || fail "entry.conf says: $(cat "$CONF/entry.conf")"
[ "$(stat -c '%U:%G %a' "$CONF/mobile")" = "av-broker:av-broker 700" ] || fail "mobile: $(stat -c '%U:%G %a' "$CONF/mobile")"
# A second run — also one without --entry — keeps the certificates and the device's password, and their mode.
material() { cat "$CONF/entry/ca.pem" "$CONF/entry/server.pem" "$CONF/entry/device.p12" "$CONF/entry/device.pass" | cksum; }
before=$(material)
setup >/dev/null
"$SRC/install/install.sh" --user agent --no-service >/dev/null
[ "$before" = "$(material)" ] || fail "another run replaced certificates or the password"
[ "$(stat -c '%U:%G %a' "$CONF/entry/ca.key")" = "root:root 600" ] || fail "an update opened the CA key"
# The device's files as the phone gets them, and a stranger's certificate for the counter-proof.
mkdir -m 0700 /tmp/entry && cd /tmp/entry
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=fremd -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign -keyout fremd-ca.key -out fremd-ca.crt 2>/dev/null
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj /CN=fremd -keyout fremd.key -out fremd.csr 2>/dev/null
printf 'extendedKeyUsage=clientAuth\n' > fremd.ext
openssl x509 -req -in fremd.csr -CA fremd-ca.crt -CAkey fremd-ca.key -CAcreateserial -days 2 -extfile fremd.ext -out fremd.crt 2>/dev/null
from_phone() {
  install -m 0600 "$CONF/entry/ca.pem" ca.crt
  openssl pkcs12 -legacy -in "$CONF/entry/device.p12" -passin "file:$CONF/entry/device.pass" -nodes -out device.pem 2>/dev/null \
    || openssl pkcs12 -in "$CONF/entry/device.p12" -passin "file:$CONF/entry/device.pass" -nodes -out device.pem 2>/dev/null \
    || fail "the device's .p12 does not open with its password"
}
from_phone
cd /
start_entry() {
  # What the unit does, without systemd: the account of the broker, the environment of entry.conf.
  (umask 077; exec setpriv --reuid=av-broker --regid=av-broker --init-groups env -i PATH=/usr/bin:/bin $(cat "$CONF/entry.conf" | tr '\n' ' ') \
    /usr/bin/node "$LIB/src/enrollment-server.ts" "$CONF") >/tmp/entry.log 2>&1 &
  entry_pid=$!
}
as_device() { curl -s "$@" --cacert /tmp/entry/ca.crt --cert /tmp/entry/device.pem --key /tmp/entry/device.pem; }
start_entry
i=0
until as_device -o /dev/null https://localhost:8443/; do
  i=$((i + 1)); [ "$i" -lt 100 ] || fail "entry origin did not start: $(cat /tmp/entry.log)"; sleep 0.1
done
# AC-P124-8: no certificate, or one of another CA, gets no answer — the agent's account neither.
for cert in "" "--cert /tmp/entry/fremd.crt --key /tmp/entry/fremd.key"; do
  # shellcheck disable=SC2086
  if curl -s -o /dev/null --cacert /tmp/entry/ca.crt $cert https://localhost:8443/; then fail "entry origin answered without a certificate of a device: '$cert'"; fi
done
if runuser -u agent -- curl -s -o /dev/null --cacert /tmp/entry/ca.crt https://localhost:8443/; then fail "the agent reached the entry origin"; fi
if runuser -u agent -- cat "$CONF/entry/device.p12" >/dev/null 2>&1; then fail "the agent read the device certificate"; fi
page=$(as_device https://localhost:8443/) || fail "no page: $(cat /tmp/entry.log)"
echo "$page" | grep -q 'name="target"' || fail "the page has no form: $page"
# A device may try any address of the name: the service listens on each of them.
for address in 127.0.0.1 "[::1]"; do
  as_device --resolve "localhost:8443:$address" -o /dev/null https://localhost:8443/ || fail "no answer on $address: $(cat /tmp/entry.log)"
done
# AC-P124-3: what the device confirms is stored and in force; the value is in no answer and no listing.
DEVICEKEY=Schlehe-1903
as_device -o /tmp/entry.out -w '%{http_code}' -H 'Origin: https://localhost:8443' --data-urlencode 'kind=new' --data-urlencode 'name=geraet' \
  --data-urlencode 'secret=GERAET_KEY' --data-urlencode 'target=http://127.0.0.1:19000' --data-urlencode 'paths=/v1' \
  --data-urlencode 'header=authorization' --data-urlencode 'template=Bearer {secret}' --data-urlencode 'check=/v1/x' \
  --data-urlencode 'origin=agent' --data-urlencode "value=$DEVICEKEY" https://localhost:8443/ > /tmp/entry.status
[ "$(cat /tmp/entry.status)" = 201 ] || fail "entry answered $(cat /tmp/entry.status): $(cat /tmp/entry.out) $(cat /tmp/entry.log)"
grep -Eq "$DEVICEKEY|entry:" /tmp/entry.out /tmp/entry.log && fail "value in an answer or the log"
gurl=$(agent av-zugang url geraet) || fail "the device rule is not listed: $(agent av-zugang list)"
i=0
answer=$(agent /usr/bin/node -e "fetch('$gurl/v1/x').then(async (r) => console.log(await r.text()))" 2>/dev/null || true)
until [ "$answer" = "you sent Bearer ***GERAET_KEY***" ]; do
  i=$((i + 1)); [ "$i" -lt 200 ] || fail "the device rule is not in force: $answer"; sleep 0.1
  answer=$(agent /usr/bin/node -e "fetch('$gurl/v1/x').then(async (r) => console.log(await r.text()))" 2>/dev/null || true)
done
grep -q "/v1/x Bearer $DEVICEKEY" /tmp/upstream.log || fail "the target did not get the device's key"
listing=$(agent av-zugang list)
echo "$listing" | grep -q "http      geraet  http://127.0.0.1:18500  (GERAET_KEY, bereit, vom Gerät)" || fail "listing: $listing"
echo "$listing" | grep -q "^Eingabe:  https://localhost:8443  (antwortet)" || fail "listing: $listing"
echo "$listing" | grep -q "$DEVICEKEY" && fail "value in the listing"
checked=$(agent av-zugang check geraet) || fail "check: $checked"
echo "$checked" | grep -q "OK    http      geraet  HTTP 200" || fail "check said: $checked"
echo "$checked" | grep -q "$DEVICEKEY" && fail "value in the check"
agent "$LIB/install/verify.sh" > /tmp/verify.out || fail "verify with the entry origin: $(cat /tmp/verify.out)"
grep -q "OK    Eingabe-Origin antwortet" /tmp/verify.out || fail "verify said: $(cat /tmp/verify.out)"
grep -q "OK    $CONF/entry nicht lesbar" /tmp/verify.out || fail "verify said: $(cat /tmp/verify.out)"
# AC-P124-4: the same name again is refused and changes nothing.
code=$(as_device -o /dev/null -w '%{http_code}' -H 'Origin: https://localhost:8443' --data-urlencode 'kind=new' --data-urlencode 'name=geraet' \
  --data-urlencode 'secret=GERAET_KEY' --data-urlencode 'target=http://127.0.0.1:19000' --data-urlencode 'value=anderer' \
  --data-urlencode 'template=Bearer {secret}' --data-urlencode 'check=/v1/x' https://localhost:8443/)
[ "$code" = 400 ] || fail "the same name was taken again: $code"
grep -q "Bearer {secret}" "$CONF/mobile/rule-geraet.json" || fail "the rule was changed"
[ "$(cat "$CONF/mobile/GERAET_KEY")" = "$DEVICEKEY" ] || fail "the value was replaced"
if runuser -u agent -- cat "$CONF/mobile/GERAET_KEY" >/dev/null 2>&1; then fail "the agent read what the device stored"; fi
# A lost device: --reset-device makes a new device CA; the old certificate gets nothing from then on.
kill "$entry_pid"
cp /tmp/entry/ca.crt /tmp/entry/alt-ca.crt
cp /tmp/entry/device.pem /tmp/entry/alt-device.pem
setup --reset-device > /tmp/entry-reset.out
grep -q "Alte Geräte-Zertifikate gelten nicht mehr" /tmp/entry-reset.out || fail "reset said: $(cat /tmp/entry-reset.out)"
cmp -s /tmp/entry/alt-ca.crt "$CONF/entry/ca.pem" && fail "--reset-device kept the device CA"
cd /tmp/entry && from_phone && cd /
start_entry
i=0
until as_device -o /dev/null https://localhost:8443/; do
  i=$((i + 1)); [ "$i" -lt 100 ] || fail "entry origin did not start after the reset: $(cat /tmp/entry.log)"; sleep 0.1
done
if curl -s -o /dev/null --cacert /tmp/entry/ca.crt --cert /tmp/entry/alt-device.pem --key /tmp/entry/alt-device.pem https://localhost:8443/; then fail "the certificate of the lost device was accepted"; fi
# Another host under --entry gets another server certificate; device CA and device certificate stay.
before_ca=$(cksum < "$CONF/entry/ca.pem")
before_device=$(cksum < "$CONF/entry/device.p12")
before_server=$(cksum < "$CONF/entry/server.pem")
"$SRC/install/install.sh" --user agent --no-service --entry 127.0.0.1:8443 --hub https://hub.example.org >/dev/null
[ "$(cksum < "$CONF/entry/ca.pem")" = "$before_ca" ] && [ "$(cksum < "$CONF/entry/device.p12")" = "$before_device" ] || fail "another host replaced the device CA or the device certificate"
[ "$(cksum < "$CONF/entry/server.pem")" != "$before_server" ] || fail "another host kept the server certificate"
[ "$(head -n 1 "$CONF/entry.conf")" = "AV_ENTRY_ORIGIN=https://127.0.0.1:8443" ] || fail "entry.conf kept the old origin"
openssl x509 -in "$CONF/entry/server.pem" -noout -ext subjectAltName 2>/dev/null | grep -q "IP Address:127.0.0.1" || fail "the server certificate does not name the new host"
openssl x509 -inform der -in "$CONF/entry/ca.crt" -noout 2>/dev/null || fail "ca.crt is not the CA in DER form"
# Two networks: one command names both pairs; one certificate names both hosts, CA and device stay.
"$SRC/install/install.sh" --user agent --no-service --entry 127.0.0.1:8443,localhost:8443 --hub https://hub.example.org,https://hub.nb.example.org >/dev/null
[ "$(head -n 1 "$CONF/entry.conf")" = "AV_ENTRY_ORIGIN=https://127.0.0.1:8443,https://localhost:8443" ] || fail "entry.conf does not name both origins"
san=$(openssl x509 -in "$CONF/entry/server.pem" -noout -ext subjectAltName 2>/dev/null)
echo "$san" | grep -q "IP Address:127.0.0.1" && echo "$san" | grep -q "DNS:localhost" || fail "the server certificate does not name both hosts: $san"
[ "$(cksum < "$CONF/entry/ca.pem")" = "$before_ca" ] && [ "$(cksum < "$CONF/entry/device.p12")" = "$before_device" ] || fail "a second network replaced the device CA or the device certificate"
"$SRC/install/install.sh" --user agent --no-service --entry 127.0.0.1:8443 --hub https://hub.example.org >/dev/null
# A set up origin that does not answer is a warning in the check, not silence.
kill "$entry_pid"
agent "$LIB/install/verify.sh" > /tmp/verify.out || fail "verify with a silent entry origin: $(cat /tmp/verify.out)"
grep -q "WARN  Eingabe-Origin eingerichtet, antwortet nicht" /tmp/verify.out || fail "verify said: $(cat /tmp/verify.out)"

step "ADR-0170: the password check answers for the hub account, and only as root"
echo "agent:Schlehe 1903" | chpasswd
ask() { "$LIB/install/unlock-check.sh"; }
[ "$(printf 'Schlehe 1903\n' | ask)" = ja ] || fail "the right password was refused"
for wrong in falsch "" "Schlehe 1903 "; do
  [ "$(printf '%s\n' "$wrong" | ask)" = nein ] || fail "a wrong password was accepted: '$wrong'"
done
[ "$(printf 'Schlehe 1903\n' | runuser -u av-broker -- "$LIB/install/unlock-check.sh")" = nein ] || fail "the service's account checked a password itself"
for unit in ancientvoid-unlock.socket ancientvoid-unlock@.service; do [ -e "/etc/systemd/system/$unit" ] || fail "$unit is not installed"; done

step "AC-P97-9: PostgreSQL without a password at the agent"
DBPASSWORD=Felsenbirne-6120
i=0
until pg_isready -q -h p97pg -U leser -d lager; do
  i=$((i + 1)); [ "$i" -lt 600 ] || fail "database did not come up"; sleep 0.2
done
install -m 0640 -o root -g av-broker /mnt/pg-ca.pem "$CONF/pg-ca.pem"
echo "LAGER_PW=$DBPASSWORD" >> "$CONF/secrets.env"
cat > "$CONF/rules.json" <<'JSON'
{
  "postgres": {
    "lager": { "port": 17391, "host": "p97pg", "user": "leser", "database": "lager", "secret": "LAGER_PW", "tls": "verify", "ca": "pg-ca.pem" },
    "lager-offen": { "port": 17392, "host": "p97pg", "user": "leser", "database": "lager", "secret": "LAGER_PW", "tls": "off" },
    "lager-fremd": { "port": 17393, "host": "p97pg", "user": "leser", "database": "lager", "secret": "LAGER_PW", "tls": "verify" }
  }
}
JSON
url=$(agent av-zugang url lager)
sql() { agent psql "$url" -v ON_ERROR_STOP=1 -tAqc "$1"; }
[ "$(sql 'select current_user, current_database()')" = "leser|lager" ] || fail "login over TLS: $(sql 'select 1' 2>&1)"
[ "$(sql 'select ssl from pg_stat_ssl where pid = pg_backend_pid()')" = t ] || fail "not encrypted"
[ "$(sql "select length(repeat('x', 5000000))")" = 5000000 ] || fail "large value"
[ "$(sql "select repeat('y', 3000000)" | wc -c)" = 3000001 ] || fail "large result"
sql 'create table t (a text)'
printf 'eins\nzwei\n' | agent psql "$url" -v ON_ERROR_STOP=1 -qc 'copy t from stdin' || fail "copy from stdin"
[ "$(sql 'select count(*) from t')" = 2 ] || fail "copy did not arrive"
[ "$(agent psql "$(agent av-zugang url lager-offen)" -tAqc 'select ssl from pg_stat_ssl where pid = pg_backend_pid()')" = f ] || fail "SCRAM without TLS"
if agent psql "$(agent av-zugang url lager-fremd)" -c 'select 1' 2>/tmp/pg.err; then fail "unknown certificate accepted"; fi
grep -q "could not be reached" /tmp/pg.err || fail "wrong error: $(cat /tmp/pg.err)"
if agent psql "postgresql://leser@127.0.0.1:17391/postgres?sslmode=disable" -c 'select 1' 2>/tmp/pg.err; then fail "another database"; fi
grep -q 'database "lager" only' /tmp/pg.err || fail "wrong error: $(cat /tmp/pg.err)"
if runuser -u other -- psql "$url" -c 'select 1' >/dev/null 2>&1; then fail "another account used the database port"; fi
echo "LAGER_PW=falsch-0000" >> "$CONF/secrets.env"
sleep 3
if sql 'select 1' 2>/tmp/pg.err; then fail "a wrong password got in"; fi
grep -q "refused the login" /tmp/pg.err || fail "wrong error: $(cat /tmp/pg.err)"
grep -Eq "$DBPASSWORD|falsch-0000" /tmp/broker.log /tmp/pg.err && fail "password in an output"

step "AC-P97-9: sudo only for the listed command"
cat > /usr/local/sbin/zeige-kennung <<'SH'
#!/bin/sh
/usr/bin/id -u
SH
chmod 0755 /usr/local/sbin/zeige-kennung
install -m 0755 -o agent -g agent /usr/local/sbin/zeige-kennung /home/agent/eigenes
cat > "$CONF/rules.json" <<'JSON'
{
  "sudo": {
    "wer": ["/usr/bin/id", "-u"],
    "ohne-nachstart": ["/usr/local/sbin/zeige-kennung"],
    "mit-nachstart": { "command": ["/usr/local/sbin/zeige-kennung", "gross"], "allowExec": true },
    "fremd": ["/home/agent/eigenes"]
  }
}
JSON
if agent sudo -n /usr/bin/id -u >/dev/null 2>&1; then fail "sudo before apply"; fi
"$LIB/install/apply.sh" >/tmp/apply.out 2>&1 || fail "apply: $(cat /tmp/apply.out)"
grep -q "sudo.fremd: .*nicht root" /tmp/apply.out || fail "changeable program accepted: $(cat /tmp/apply.out)"
[ "$(agent sudo -n /usr/bin/id -u)" = 0 ] || fail "listed command"
for refused in "/usr/bin/id" "/usr/bin/id -g" "/usr/bin/id -u -r" "/bin/sh -c id" "/home/agent/eigenes" "/usr/bin/cat /etc/ancientvoid-broker/secrets.env"; do
  # shellcheck disable=SC2086
  if agent sudo -n $refused >/dev/null 2>&1; then fail "sudo ran: $refused"; fi
done
if agent sudo -n /usr/local/sbin/zeige-kennung >/dev/null 2>&1; then fail "NOEXEC did not stop the child process"; fi
[ "$(agent sudo -n /usr/local/sbin/zeige-kennung gross)" = 0 ] || fail "allowExec"
echo '{ kaputt' > "$CONF/rules.json"
if "$LIB/install/apply.sh" >/dev/null 2>&1; then fail "apply accepted broken rules"; fi
[ "$(agent sudo -n /usr/bin/id -u)" = 0 ] || fail "broken rules removed what was in force"
echo '{}' > "$CONF/rules.json"
"$LIB/install/apply.sh" >/dev/null
if agent sudo -n /usr/bin/id -u >/dev/null 2>&1; then fail "sudo after the rule was removed"; fi
echo '{ "sudo": { "wer": ["/usr/bin/id", "-u"] } }' > "$CONF/rules.json"
"$LIB/install/apply.sh" >/dev/null
agent "$LIB/install/verify.sh" >/dev/null || fail "verify failed with sudo rules"

step "AC-P97-10: moving the old file in, proving it, deleting nothing"
install -d -m 0700 -o agent -g agent /home/agent/.config /home/agent/.config/ancientvoid
OLD=/home/agent/.config/ancientvoid/secrets.env
printf 'UMZUG_KEY=%s\nOHNE_REGEL=Mehlbeere-1002\n' "$APIKEY" > "$OLD"
chown agent:agent "$OLD"; chmod 0600 "$OLD"
cp "$OLD" /tmp/old.before
cat > "$CONF/rules.json" <<'JSON'
{
  "http": { "dienst": { "port": 17390, "upstream": "http://127.0.0.1:19000", "secret": "UMZUG_KEY", "check": "/v1/ich" } },
  "sudo": { "wer": ["/usr/bin/id", "-u"] }
}
JSON
"$LIB/install/apply.sh" >/dev/null
moved=$("$LIB/install/import.sh") || fail "import: $moved"
echo "$moved" | grep -q "UMZUG_KEY, OHNE_REGEL" || fail "import said: $moved"
echo "$moved" | grep -Eq "$APIKEY|Mehlbeere" && fail "import printed a value"
cmp -s "$OLD" /tmp/old.before || fail "the old file changed"
checked=$(agent av-zugang check) || fail "check: $checked"
echo "$checked" | grep -q "OK    http      dienst  HTTP 200" || fail "check said: $checked"
echo "$checked" | grep -q "OK    sudo      wer  in force" || fail "check said: $checked"
list=$(agent av-zugang umzug)
echo "$list" | grep -q "UMZUG_KEY: \[x\]" || fail "checklist: $list"
echo "$list" | grep -q "OHNE_REGEL: \[ \]" || fail "checklist: $list"
agent "$LIB/install/verify.sh" >/dev/null || fail "verify failed after moving in"

step "entering values: as root, without the account's editor settings"
DEBIAN_FRONTEND=noninteractive apt-get install -qq -y --no-install-recommends nano util-linux >/dev/null
if agent av-zugang-edit secrets >/dev/null 2>&1; then fail "the agent opened the editor"; fi
# Ctrl+X leaves nano without changes; "script" gives it a terminal.
printf '\030' | TERM=xterm timeout 20 script -qec "av-zugang-edit secrets" /dev/null >/tmp/edit.out 2>&1 || fail "edit: $(cat /tmp/edit.out)"
grep -q "av-zugang check" /tmp/edit.out || fail "editor did not return: $(cat -v /tmp/edit.out | tail -5)"
[ "$(stat -c '%U:%G %a' "$CONF/secrets.env")" = "root:av-broker 640" ] || fail "owner or mode changed"

step "verify notices an open file"
chmod 0755 "$CONF"; chmod 0644 "$CONF/secrets.env"
if agent "$LIB/install/verify.sh" >/tmp/open; then fail "verify passed with readable values"; fi
grep -q "FAIL .*secrets.env ist lesbar" /tmp/open || fail "wrong finding: $(cat /tmp/open)"
"$SRC/install/install.sh" --user agent --no-service >/dev/null
agent "$LIB/install/verify.sh" >/dev/null || fail "install did not repair the modes"

step "uninstall keeps the values, --purge restores the previous state"
pkill -u av-broker || true
sleep 0.5
"$SRC/install/uninstall.sh" --no-service
grep -q "$SECRET" "$CONF/secrets.env" || fail "uninstall removed values"
[ ! -e /usr/local/bin/av-zugang ] && [ ! -e "$LIB" ] || fail "programs left"
"$SRC/install/uninstall.sh" --no-service --purge
[ -z "$(state)" ] || fail "left after purge: $(state)"

echo "== all container checks passed"
