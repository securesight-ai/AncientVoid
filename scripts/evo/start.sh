#!/usr/bin/env bash
# Startet Hub-Bridge und Evo-Pool und wärmt die Optimalkonfiguration
# (Messlauf 2026-12-23: Qwen4 + Muse parallels 96-GiB-Budget).
# Ohne Argumente: qwen4-35b muse-glimmer-1.5-30b-uncensored; sonst die übergebenen Katalogmodelle.
# Läuft Halogen und ist unbenutzt, hält die Brücke es für Qwen4 an (Beschluss 25.12.2026).
# Was nicht lädt, nennt der Pool den Grund; das Skript endet dann mit 1.
set -euo pipefail
cd "$(dirname "$0")"
is_active() { systemctl --user is-active --quiet "$1" || systemctl --user start "$1"; }
is_active ancientvoid-evo
av-zugang ssh evo 'systemctl --user is-active --quiet ancientvoid-models || systemctl --user start ancientvoid-models'
if [ $# -gt 0 ]; then models=("$@"); else models=(qwen4-35b muse-glimmer-1.5-30b-uncensored); fi
node --input-type=module -e '
  import {entry} from "./catalog.mjs";
  for (const id of process.argv.slice(1))
    if (!entry(id)) { console.error("Unbekanntes Modell: " + id); process.exit(1); }
' "${models[@]}"
base=$(node --input-type=module -e 'import {baseURL} from "./catalog.mjs"; process.stdout.write(baseURL);')
key=$(node --input-type=module -e 'import {apiKey} from "./catalog.mjs"; process.stdout.write(apiKey);')
failed=0
for id in "${models[@]}"; do
  echo "Wärme vor: $id"
  out=$(curl -sN -H "Authorization: Bearer $key" -H "Content-Type: application/json" \
    -d "{\"model\":\"$id\"}" "$base/warm")
  if grep -q '"ready":true' <<<"$out"; then
    echo "Läuft: $id"
  else
    echo "Nicht geladen: $id — $(sed -n 's/.*"error":"\(.*\)".*/\1/p' <<<"$out" | tail -1)"
    failed=1
  fi
done
[ "$failed" = 0 ] && echo "Fertig: Modelle laufen und bleiben fünf Minuten im Pool."
exit "$failed"
