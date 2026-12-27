---
id: P0008
title: Architektur-Guards maskieren dieselben Quelltexte mehrfach
status: solved
area: scripts
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0008: Architektur-Guards maskieren dieselben Quelltexte mehrfach

**Suspected cause:** `maskSource` läuft je Messgröße erneut über dieselbe Datei (26.905 Aufrufe für 4.294 verschiedene Texte, 47 % der CPU).

## Attempts

- V1 2026-12-27
  - **Context:** Node 26, lokaler Arbeitsbaum, `main` 431d043c7, je 7 Läufe
  - **Change:** Ergebnis von `maskSource` je Quelltext merken (`scripts/check-core-migration.mjs`)
  - **Why:** größter Posten im CPU-Profil von `check:architektur`
  - **Hypothesis:** wiederholtes Maskieren derselben Texte
  - **Expected (before the test):** Guard 1,5–2x schneller, `--json`-Ausgabe identisch
  - **Result:** Median `check-architektur` 11,2 → 7,6 s (1,47x, knapp unter der Erwartung), `--note-1` 7,9 → 4,7 s (1,7x), `check-core-migration` 1,3 → 1,0 s; Wechselmessung `--note-1` unter Last 12,3 → 8,5 s; `--json` in ratchet, note-1 und status byte-gleich; 198 Guard-Tests grün
  - **Decision:** adopted
  - **Evidence:** CPU-Profil: `maskSource` 47 % → 11 %; Rest ist vor allem der Unterprozess `check-di.mjs --json`
