#!/bin/sh
# EPIC-P97 / ADR-0139: installs the access broker in a throwaway container and
# proves separation, SSH, API, PostgreSQL and sudo there. Needs docker, openssl and
# the images node:26 and postgres:17-alpine. Publishes no port; removes what it made.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd -P)
name=p97-test-broker-$$
database=p97-test-pg-$$
network=p97-test-net-$$
work=$(mktemp -d)
cleanup() {
  docker rm -f -v "$name" "$database" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=p97pg \
  -addext subjectAltName=DNS:p97pg -keyout "$work/server.key" -out "$work/server.crt" 2>/dev/null
cat > "$work/tls.sh" <<'TLS'
cp /certs/server.crt /certs/server.key "$PGDATA/"
chmod 0600 "$PGDATA/server.key"
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "ALTER SYSTEM SET ssl = on"
TLS
chmod 0755 "$work"
chmod 0644 "$work"/*

docker network create "$network" >/dev/null
# The password is invented and lives only as long as this container.
docker run -d --name "$database" --network "$network" --network-alias p97pg \
  -e POSTGRES_USER=leser -e POSTGRES_DB=lager -e POSTGRES_PASSWORD=Felsenbirne-6120 \
  -v "$work:/certs:ro" -v "$work/tls.sh:/docker-entrypoint-initdb.d/tls.sh:ro" postgres:17-alpine >/dev/null
docker run --rm --name "$name" --network "$network" -v "$repo/apps/broker:/mnt/broker:ro" -v "$work/server.crt:/mnt/pg-ca.pem:ro" \
  node:26 sh /mnt/broker/test/container/run.sh
