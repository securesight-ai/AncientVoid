#!/bin/sh
# EPIC-P97 / ADR-0139: installs the access broker in a throwaway container and
# proves the separation there. Needs docker and the image node:26; publishes no port.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd -P)
name=p97-test-broker-$$
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
docker run --rm --name "$name" -v "$repo/apps/broker:/mnt/broker:ro" node:26 sh /mnt/broker/test/container/run.sh
