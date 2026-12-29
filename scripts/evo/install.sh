#!/usr/bin/env bash
# Erstinstallation und Update auf dem Hub-Rechner mit dem Vermittlerzugang "evo".
# Eigene Provider-Dateien (av-evo) bleiben beim Update stehen, fremde bleiben
# unangetastet. Ein Update startet Pool und Brücke neu.
set -euo pipefail
cd "$(dirname "$0")"
dir="$HOME/.local/lib/ancientvoid-evo"
oc="$HOME/.config/opencode/opencode.jsonc"
pi="$HOME/.pi/agent/extensions/ancientvoid-evo.ts"
if [[ -e "$pi" ]] && ! grep -q "ancientvoid-evo/pi.mjs" "$pi"; then
  echo "Vorhandene Pi-Erweiterung prüfen. Keine Dateien überschrieben: $pi" >&2
  exit 1
fi
if [[ -e "$oc" ]] && ! grep -q '"av-evo"' "$oc"; then
  echo "Vorhandene OpenCode-Konfiguration prüfen. Keine Dateien überschrieben: $oc" >&2
  exit 1
fi
mkdir -p "$dir" ~/.config/systemd/user
# Halogen gehört securesight: Die Brücke startet und stoppt seine Units über den
# Vermittler und liest die Antworten über den Zugang „evo-qwen“ (Beschluss 25.12.2026).
av-zugang ssh evo-securesight 'systemctl --user cat halogen-uncensored-server.service halogen-server.service >/dev/null' \
  || { echo "Kein Zugriff auf Halogens Units: av-zugang ssh evo-securesight prüfen" >&2; exit 1; }
av-zugang url evo-qwen >/dev/null || { echo "Zugang evo-qwen fehlt beim Vermittler" >&2; exit 1; }
# Refuse to advertise missing Loom model cards, dead weight links or a
# missing engine binary (Beschluss 23.12.2026: spezielle Engines nur).
node --input-type=module -e '
  import {models} from "./catalog.mjs";
  for (const m of models.values()) console.log(m.dir);
' | av-zugang ssh evo '
  set -e
  test -x "$HOME/.local/bin/loom-serve" || { echo "loom-serve fehlt" >&2; exit 1; }
  # Der Pool fragt den freien Grafikspeicher über /dev/kfd ab (kfd.mjs).
  command -v python3 >/dev/null || { echo "python3 fehlt auf dem Evo" >&2; exit 1; }
  while read -r dir; do
    test -s "$dir/model.json" || { echo "Modelkarte fehlt: $dir" >&2; exit 1; }
    test -z "$(find "$dir" -xtype l -print -quit)" || { echo "Toter Symlink in $dir" >&2; exit 1; }
  done'
tar cf - catalog.mjs server.mjs pool.mjs kfd.mjs toolname.mjs stromzaehler.mjs metriken.mjs ancientvoid-models.service | av-zugang ssh evo '
  set -e
  mkdir -p ~/.local/lib/ancientvoid-models ~/.config/systemd/user
  cd ~/.local/lib/ancientvoid-models
  tar xf -
  install -m644 ancientvoid-models.service ~/.config/systemd/user
  systemctl --user daemon-reload
  # Enable alone leaves a running service on its old code.
  systemctl --user enable ancientvoid-models </dev/null >/dev/null
  systemctl --user restart ancientvoid-models </dev/null'
install -m600 catalog.mjs bridge.mjs pi.mjs "$dir/"
install -m755 start.sh "$dir/"
install -m644 ancientvoid-evo.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable ancientvoid-evo >/dev/null 2>&1
systemctl --user restart ancientvoid-evo
if [[ ! -e "$oc" ]]; then
  mkdir -p "$(dirname "$oc")"
  # noclobber: eine vorhandene Konfiguration wird nie überschrieben.
  set -C
  node opencode.mjs > "$oc"
  set +C
  opencode reload
fi
if [[ ! -e "$pi" ]]; then
  mkdir -p "$(dirname "$pi")"
  printf 'export {default} from "%s/pi.mjs";\n' "$dir" > "$pi"
fi
pi --list-models | grep av-evo
opencode models | grep av-evo
