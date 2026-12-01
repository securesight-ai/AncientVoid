#!/bin/sh
# Runs as root inside a throwaway container (scripts/test-broker-container.sh).
set -eu

fail() { echo "CONTAINER FAIL: $*" >&2; [ -f /tmp/broker.log ] && cat /tmp/broker.log >&2; exit 1; }
step() { echo "== $*"; }
state() { ls -d /etc/ancientvoid-broker /etc/sudoers.d/ancientvoid-broker /usr/local/lib/ancientvoid-broker /usr/local/bin/av-zugang /etc/systemd/system/ancientvoid-broker.service 2>/dev/null || true; getent passwd av-broker || true; getent group av-broker || true; }

step "packages"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -qq -y --no-install-recommends acl openssh-client openssh-server sudo postgresql-client procps >/dev/null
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
