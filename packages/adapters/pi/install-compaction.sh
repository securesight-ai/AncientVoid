#!/usr/bin/env bash
# pi-Extension für die Verdichtung nach ~/.pi/agent/extensions legen
# (derselbe Ort wie ancientvoid-evo und ancientvoid-todowrite). Überschreibt eine ältere Kopie derselben Datei.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)/extensions/compaction.ts"
dest_dir="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/extensions"
dest="$dest_dir/ancientvoid-compaction.ts"
mkdir -p "$dest_dir"
install -m644 "$src" "$dest"
echo "compaction liegt unter $dest"
