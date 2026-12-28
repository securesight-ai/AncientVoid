---
id: BUG-0500
slug: tmux-faellt-auf-standard-server
status: fixed
severity: S2
area: workers
instance: dev
commit: "5e8f10cd7"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1921"
epic: ""
created: 2026-12-28
reporter: "Claude Code"
---

# BUG-0500 — Ein fehlender tmux-Ordner lenkt Befehle auf den Server des laufenden Hubs

## Gesehen

Mit einem `TMUX_TMPDIR`, den es nicht gibt, spricht tmux den Standard-Server an — dort laufen die Sessions des
Hubs. Ein Schaden ist nicht beobachtet.

## Erwartet

Ein Aufruf gegen einen Wegwerf-Server schlägt fehl, wenn es dessen Socket nicht gibt.

## Repro

1. `TMUX_TMPDIR=/gibt/es/nicht tmux display-message -p '#{socket_path}'` bei laufendem Standard-Server.

**Ergebnis nach Schritt 1:** der Standard-Socket.

**Häufigkeit:** immer. Im Produkt braucht es das Zeitfenster zwischen Suchen und Beenden in `hubctl workers prune`.

## Umgebung

| Feld | Wert |
|---|---|
| Commit | `a2d1c36ac` |
| Repro-Weg | CLI |

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/workers/test/orphans.test.ts` (Attrappe statt tmux) | rot |

## Eingrenzung

`packages/workers/src/orphans.ts` (`tmux`), Abbauten in `e2e/support/hub.ts`, `scripts/messlauf-p7.mjs` und zwei Tests.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
