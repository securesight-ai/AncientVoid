#!/usr/bin/env bash
# Läuft auf dem Evo. Ein Modell, Vulkan-GPU, ein Slot, Kontext 16384, eigene transiente Unit.
# Aufruf: modell-lauf.sh start <alias> <gguf> [ctx]   |   modell-lauf.sh stop
set -u
L=$HOME/tools/llama-b13517; U=av-bench-gpu; P=18400; O=$HOME/av-bench/serie
mkdir -p "$O"
case "${1:-}" in
start)
  alias=$2; path=$3; ctx=${4:-16384}
  systemctl --user stop "$U" 2>/dev/null; sleep 1
  t0=$(date +%s)
  systemd-run --user --unit "$U" --collect -p StandardOutput=file:"$O/server-$alias.log" -p StandardError=file:"$O/server-$alias.log" \
    env LD_LIBRARY_PATH=$L "$L/llama-server" -m "$path" --alias "$alias" --host 127.0.0.1 --port $P -c "$ctx" \
    --no-context-shift --no-webui -np 1 --jinja --temp 1.0 --top-p 0.95 --threads 8 --cache-ram 512 ${NGL--ngl 99} ${EXTRA:-} >/dev/null || { echo START-FEHLER; exit 1; }
  for i in $(seq 1 1800); do
    curl -s --max-time 2 "http://127.0.0.1:$P/v1/models" | grep -q "\"$alias\"" && { echo "READY $(( $(date +%s) - t0 ))s"; exit 0; }
    systemctl --user is-active --quiet "$U" || { echo "ABGESTÜRZT"; tail -5 "$O/server-$alias.log"; exit 2; }
    sleep 1
  done
  echo ZEITLIMIT; exit 3 ;;
stop) systemctl --user stop "$U"; echo gestoppt ;;
mem) echo "gtt_gib=$(awk '{printf "%.1f",$1/1073741824}' /sys/class/drm/card1/device/mem_info_gtt_used) avail_gib=$(awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo)" ;;
esac
