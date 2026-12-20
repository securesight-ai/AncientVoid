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
# Refuse to advertise missing weights or a changed Muse revision.
node --input-type=module -e '
  import {models} from "./catalog.mjs";
  for(const {path,sha256} of models.values())
    console.log((sha256 ?? "-")+" "+path);
' | av-zugang ssh evo '
  set -e
  while read -r digest path; do
    test -s "$path" || { echo "Gewichte fehlen: $path" >&2; exit 1; }
    if [[ "$path" == *-00001-of-00002.gguf ]]; then
      test -s "${path%-00001-of-00002.gguf}-00002-of-00002.gguf" || { echo "Zweiter Teil fehlt: $path" >&2; exit 1; }
    fi
    if test "$digest" != "-"; then
      echo "$digest  $path" | sha256sum -c -
    fi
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
install -m644 ancientvoid-evo.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now ancientvoid-evo
set -C
node opencode.mjs > "$oc"
printf 'export {default} from "%s/pi.mjs";\n' "$dir" > "$pi"
opencode reload
pi --list-models | grep av-evo
opencode models | grep av-evo
