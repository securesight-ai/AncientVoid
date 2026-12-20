#!/usr/bin/env bash
# EPIC-P119 T119.9: pi-Extension todowrite nach ~/.pi/agent/extensions legen
# (derselbe Ort wie ancientvoid-evo). Überschreibt eine ältere Kopie derselben Datei.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)/extensions/todowrite.ts"
dest_dir="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions"
dest="$dest_dir/ancientvoid-todowrite.ts"
mkdir -p "$dest_dir"
install -m644 "$src" "$dest"
echo "todowrite liegt unter $dest"
