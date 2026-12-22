#!/usr/bin/env bash
# Läuft auf dem Hub-Rechner. Modelle nacheinander auf dem Evo (GPU, Halogen vorher gestoppt):
# Server starten, Suite (3 Wiederholungen) und optional Moorhuhn mit Pi, Server stoppen.
# Aufruf: bench-serie.sh <ausgabeordner> <moorhuhn:0|1> <prd.md> id=pfad [id=pfad ...]
set -u
OUT=$1; MH=$2; PRD=$3; shift 3
D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
av-zugang ssh evo "mkdir -p ~/av-bench/serie && cat > ~/av-bench/serie/modell-lauf.sh" < "$D/modell-lauf.sh"
ssh -N -L 127.0.0.1:18400:127.0.0.1:18400 -o ExitOnForwardFailure=yes -o BatchMode=yes evo & TUN=$!
trap 'kill $TUN 2>/dev/null' EXIT
for spec in "$@"; do
  id=${spec%%=*}; path=${spec#*=}
  echo "=== $id $(date -Is)" | tee -a "$OUT/serie.log"
  r=$(av-zugang ssh evo "bash ~/av-bench/serie/modell-lauf.sh start '$id' '$path' '${CTX:-16384}'" 2>&1 | grep -E 'READY|FEHLER|ABGEST|ZEITLIMIT' | tail -3); echo "$r" | tee -a "$OUT/serie.log"
  echo "$id: $r" >> "$OUT/start-$id.txt"
  if ! grep -q READY <<<"$r"; then av-zugang ssh evo "bash ~/av-bench/serie/modell-lauf.sh stop" >/dev/null 2>&1; continue; fi
  av-zugang ssh evo "bash ~/av-bench/serie/modell-lauf.sh mem" >> "$OUT/start-$id.txt" 2>&1
  export BENCH_BASE_URL=http://127.0.0.1:18400/v1 BENCH_MODEL=$id BENCH_CONTEXT=${CTX:-16384}
  [ "${SUITE:-1}" = 1 ] && node "$D/bench-pi.mjs" --provider bench --ext "$D/bench-provider.mjs" --model "$id" --out "$OUT" --timeout 900 --reps 3 2>&1 | tee -a "$OUT/serie.log"
  av-zugang ssh evo "bash ~/av-bench/serie/modell-lauf.sh mem" >> "$OUT/start-$id.txt" 2>&1
  if [ "$MH" = 1 ]; then
    node "$D/bench-moorhuhn-kai.mjs" --provider bench --ext "$D/bench-provider.mjs" --model "$id" --prompt "$PRD" --out "$OUT" 2>&1 | tee -a "$OUT/serie.log"
    av-zugang ssh evo "cat ~/av-bench/serie/server-$id.log" > "$OUT/$id/server.log" 2>/dev/null
  fi
  av-zugang ssh evo "bash ~/av-bench/serie/modell-lauf.sh stop" >/dev/null 2>&1
done
echo "SERIE-ENDE $(date -Is)" | tee -a "$OUT/serie.log"
