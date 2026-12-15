---
id: BUG-0381
slug: k2-leere-stichprobe
status: done
severity: S3
area: scripts
instance: dev
commit: "d12ab4d75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1261"
epic: "EPIC-P112"
created: 2026-12-15
reporter: "Codex"
---

# BUG-0381 — K2 meldet PASS ohne zugeordnete Frames

## Gesehen und Repro

15.12.2026, 23:59 MEZ, Node 26.12.0. Die unverändert extrahierte
Auswertung aus `scripts/k2-frame-lag.mjs` besteht bei leerem Journal
und leerer DOM-Stichprobe. Vier rote Fälle in
`node_modules/.bin/vitest run scripts/k2-result.test.mjs`.
Die Schleife startet bei gerenderten Zeilen. Fehlt eine Zeile, kann sie
das Budget nie überschreiten. Bei null Treffern bleibt `over.length === 0`.

## Erwartet

Nur gültige, vollständige Werte aus dem Emit-Fenster [Start, Ende)
dürfen bestehen. Nachlauf für spätes Rendern zulassen. Fehlende Zeilen
und ungültige Zeiten ausweisen, leeres Fenster mit Exit 1 ablehnen.

## Nachweis

Vier Tests grün. Funktionsprobe am 16.12.2026 auf omarchy, Node 26.12.0,
Chromium, Dummy, `node scripts/k2-frame-lag.mjs 10` auf d12ab4d75 mit Patch.
322 Sequenzen, davon 20 vor Beginn, 301 zugeordnet, eine nach dem Fenster.
Keine fehlenden oder ungültigen Werte. Kein Ruhevergleich für T112.117.
