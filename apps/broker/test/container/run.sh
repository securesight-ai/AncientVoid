#!/bin/sh
# Runs as root inside a throwaway container (scripts/test-broker-container.sh).
set -eu

fail() { echo "CONTAINER FAIL: $*" >&2; [ -f /tmp/broker.log ] && cat /tmp/broker.log >&2; exit 1; }
step() { echo "== $*"; }
state() { ls -d /etc/ancientvoid-broker /etc/sudoers.d/ancientvoid-broker /usr/local/lib/ancientvoid-broker /usr/local/bin/av-zugang /etc/systemd/system/ancientvoid-broker.service 2>/dev/null || true; getent passwd av-broker || true; getent group av-broker || true; }

step "packages"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -qq -y --no-install-recommends acl openssh-client openssh-server sudo postgresql-client procps rsync >/dev/null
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

# What the unit does, without systemd.
start_broker() {
  rm -rf /run/ancientvoid-broker
  install -d -m 0700 -o av-broker -g av-broker /run/ancientvoid-broker
  setfacl -m "u:$uid:x" -m "d:u:$uid:rw" /run/ancientvoid-broker
  (umask 077; exec setpriv --reuid=av-broker --regid=av-broker --init-groups env -i /usr/bin/node "$LIB/src/main.ts" --config "$CONF" --run /run/ancientvoid-broker --allow-uid "$uid") >/tmp/broker.log 2>&1 &
  i=0
  until grep -q ready /tmp/broker.log; do
    i=$((i + 1)); [ "$i" -lt 100 ] || fail "broker did not start"; sleep 0.1
  done
}
agent() { runuser -u agent -- "$@"; }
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
