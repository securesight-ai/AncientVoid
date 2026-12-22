#!/usr/bin/env bash
# Evo: ROCmFPX-llama-server (Vulkan) für DeepSeek V4.1 Flash 1214 (Harsha001 E312), Port 127.0.0.1:18400.
# Aufruf: rocmfpx-lauf.sh start <alias> | stop. Einstellungen laut Modellkarte: -lm dio -lzm on (Engram bleibt auf der SSD).
B=${ROCMFPX_BIN:-$HOME/rocmfpx/out/bin}
M=${ROCMFPX_MODEL:-/srv/android/ancientvoid-gen/deepseek-1214-strixhalo/IQ1_S_ROCMIQ-E312/DeepSeek-V4.1-Flash-1214-StrixHalo-IQ1_S_ROCMIQ-E312-00001-of-00002.gguf}
case $1 in
start)
  systemctl --user stop av-rocmfpx-serve 2>/dev/null
  t0=$(date +%s)
  systemd-run --user --unit=av-rocmfpx-serve --collect -E LD_LIBRARY_PATH="$B" \
    "$B/llama-server" -m "$M" --alias "$2" -ngl 99 -lm dio -lzm on -c ${CTX:-262144} -ub ${UB:-2048} -np 1 \
    --no-context-shift --no-webui --jinja --temp 1.0 --top-p 0.95 --threads 8 --cache-ram 512 \
    --host 127.0.0.1 --port 18400 --log-file "${LOG:-$HOME/rocmfpx-serve.log}" ${EXTRA:-} >/dev/null || { echo START-FEHLER; exit 1; }
  for i in $(seq 1 1800); do
    curl -s --max-time 2 http://127.0.0.1:18400/v1/models | grep -q "$2" && { echo "READY $(( $(date +%s) - t0 ))s"; exit 0; }
    systemctl --user is-active -q av-rocmfpx-serve || { echo ABGESTÜRZT; tail -15 "${LOG:-$HOME/rocmfpx-serve.log}"; exit 2; }
    sleep 1
  done; echo ZEITLIMIT ;;
stop) systemctl --user stop av-rocmfpx-serve; echo gestoppt ;;
esac
