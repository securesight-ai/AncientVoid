#!/usr/bin/env bash
# DeepSeek V4.1 Flash (gufo, DSpark) nach Kais Moorhuhn-Protokoll. Aufruf: bench-gufo-kai.sh <ausgabe> <prompt> <alias> <modell im Container> [dspark-datei im Container] [GUFO_DIR]
set -u
OUT=$1; PRD=$2; ID=$3; M=$4; DR=${5:-}; export GUFO_DIR=${6:-/srv/android/ancientvoid-gen/deepseek-1214}
D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT/$ID"
av-zugang ssh evo "cat > ~/av-bench/serie/gufo-lauf.sh" < "$D/gufo-lauf.sh" 2>/dev/null
r=$(av-zugang ssh evo "GUFO_DIR=$GUFO_DIR GUFO_ARGS='${GUFO_ARGS:-}' CTX=262144 bash ~/av-bench/serie/gufo-lauf.sh start '$ID' '$M' '$DR'" 2>&1 | grep -E 'READY|FEHLER|ABGEST|ZEITLIMIT' | tail -1); echo "$ID $r" | tee -a "$OUT/serie.log"
grep -q READY <<<"$r" || exit 1
ssh -N -L 127.0.0.1:18400:127.0.0.1:18400 -o ExitOnForwardFailure=yes -o BatchMode=yes evo & TUN=$!
trap 'kill $TUN 2>/dev/null' EXIT; sleep 2
export BENCH_BASE_URL=http://127.0.0.1:18400/v1 BENCH_MODEL=$ID BENCH_CONTEXT=262144 BENCH_MAXTOK=${BENCH_MAXTOK:-32768}
node "$D/bench-moorhuhn-kai.mjs" --provider bench --ext "$D/bench-provider.mjs" --model "$ID" --thinking "${THINKING:-xhigh}" --prompt "$PRD" --out "$OUT" 2>&1 | tee -a "$OUT/serie.log"
av-zugang ssh evo "docker logs av-gufo-serve 2>&1" > "$OUT/$ID/server.log" 2>/dev/null
av-zugang ssh evo "bash ~/av-bench/serie/gufo-lauf.sh stop" >/dev/null 2>&1
