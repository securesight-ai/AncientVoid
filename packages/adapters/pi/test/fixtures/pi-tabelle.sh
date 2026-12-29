#!/bin/sh
# nachgestellt am 29.12.2026 nach `pi --list-models` (Spalten provider/model/context/max-out/thinking/images)
cat <<'TXT'
provider model context max-out thinking images
strata qwen3-8 262.1K 32.8K yes yes
abyss denkt-nein 262.1K 32.8K no yes
TXT
