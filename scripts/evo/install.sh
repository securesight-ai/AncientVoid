#!/usr/bin/env bash
# Installation auf dem Hub-Rechner mit dem Vermittlerzugang "evo".
set -euo pipefail
cd "$(dirname "$0")"
dir="$HOME/.local/lib/ancientvoid-evo"
oc="$HOME/.config/opencode/opencode.jsonc"
pi="$HOME/.pi/agent/extensions/ancientvoid-evo.ts"
mkdir -p "$dir" "$(dirname "$pi")" "$(dirname "$oc")" ~/.config/systemd/user
if [[ -e "$oc" || -e "$pi" ]]; then
  echo "Vorhandene Provider-Dateien prüfen. Keine Dateien überschrieben." >&2
  exit 1
fi
# Refuse to advertise missing Loom model cards, dead weight links or a
# missing engine binary (Beschluss 23.12.2026: spezielle Engines nur).
node --input-type=module -e '
  import {models} from "./catalog.mjs";
  for (const m of models.values()) console.log(m.dir);
' | av-zugang ssh evo '
  set -e
  test -x "$HOME/.local/bin/loom-serve" || { echo "loom-serve fehlt" >&2; exit 1; }
  while read -r dir; do
    test -s "$dir/model.json" || { echo "Modelkarte fehlt: $dir" >&2; exit 1; }
    test -z "$(find "$dir" -xtype l -print -quit)" || { echo "Toter Symlink in $dir" >&2; exit 1; }
  done'
tar cf - catalog.mjs server.mjs pool.mjs ancientvoid-models.service | av-zugang ssh evo '
  set -e
  mkdir -p ~/.local/lib/ancientvoid-models ~/.config/systemd/user
  cd ~/.local/lib/ancientvoid-models
  tar xf -
  install -m644 ancientvoid-models.service ~/.config/systemd/user
  systemctl --user daemon-reload
  systemctl --user enable --now ancientvoid-models'
install -m600 catalog.mjs bridge.mjs pi.mjs "$dir/"
install -m755 start.sh "$dir/"
install -m644 ancientvoid-evo.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now ancientvoid-evo
set -C
node opencode.mjs > "$oc"
printf 'export {default} from "%s/pi.mjs";\n' "$dir" > "$pi"
opencode reload
pi --list-models | grep av-evo
opencode models | grep av-evo
