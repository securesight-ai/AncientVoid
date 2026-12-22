#!/usr/bin/env bash
# Evo: gufo serve llm im Container, Port 127.0.0.1:18400. Aufruf: gufo-lauf.sh start <alias> <modellpfad im Container> [dspark-pfad] | stop
# GUFO_ARGS: weitere Argumente (z. B. "--speculative dflash2 --dflash-model /m/...", "--speculative mtp --mtp-model ... --mmproj ...", "--reasoning-effort xhigh").
M=${GUFO_DIR:-/srv/android/ancientvoid-gen/deepseek-1214}
case $1 in
start)
  docker rm -f av-gufo-serve >/dev/null 2>&1
  spec=(); [ -n "${4:-}" ] && spec=(--speculative dspark --dspark-model "$4")
  t0=$(date +%s)
  docker run -d --name av-gufo-serve --user $(id -u):$(id -g) -e HOME=/tmp --device /dev/kfd --device /dev/dri --group-add 983 --group-add 987 --ipc=host --ulimit memlock=-1:-1 \
    -v "$M":/m:ro -p 127.0.0.1:18400:8080 ghcr.io/gufo-org/toolboxes/gufo-runtime:latest gufo serve llm -m "$3" --served-model-name "$2" -i 0.0.0.0 -p 8080 -c ${CTX:-262144} "${spec[@]}" ${GUFO_ARGS:-} >/dev/null || { echo START-FEHLER; exit 1; }
  for i in $(seq 1 1800); do
    curl -s --max-time 2 http://127.0.0.1:18400/v1/models | grep -q "$2" && { echo "READY $(( $(date +%s) - t0 ))s"; exit 0; }
    [ "$(docker inspect -f '{{.State.Running}}' av-gufo-serve 2>/dev/null)" = true ] || { echo ABGESTÜRZT; docker logs --tail 8 av-gufo-serve 2>&1; exit 2; }
    sleep 1
  done; echo ZEITLIMIT ;;
stop) docker stop av-gufo-serve >/dev/null 2>&1; docker rm -f av-gufo-serve >/dev/null 2>&1; echo gestoppt ;;
esac
