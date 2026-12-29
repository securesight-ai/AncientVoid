---
id: P0066
title: Projektgedaechtnis-Leser zu langsam: git log mit einem Pfad je Datei
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: [claude-opus-5-5]
adr: [0187]
skills: []
superseded_by:
---

# P0066: Projektgedaechtnis-Leser zu langsam: git log mit einem Pfad je Datei

**Suspected cause:** Der Leser (EPIC-P132 T132.3) übergibt `git log` jede Akte und jedes ADR als eigenen Pfad; Git prüft jeden Pfad an jedem Commit.

## Attempts

- V1 2026-12-29
  - **Context:** `readProjectMemory` gegen `/home/kaib/repos/AncientVoid` (67 Akten, 185 ADRs), sechs Läufe nacheinander, Node 26, CachyOS.
  - **Change:** keine; erste Messung des fertigen Lesers.
  - **Why:** EPIC-P132 §3.4 hatte vorab „unter 50 ms“ notiert.
  - **Hypothesis:** Lesen beim Aufruf ohne Index ist billig genug.
  - **Expected (before the test):** unter 50 ms je Aufruf.
  - **Result:** 998, 995, 1040, 741, 604, 599 ms. Erwartung verfehlt. `git log` mit drei Ordnern dauerte für sich 61 ms.
  - **Decision:** rejected; Ursache in der Zahl der Pfade vermutet.
  - **Evidence:** Messskript `/tmp/claude-messung/miss.ts` (nicht eingecheckt), Ausgabe oben.
- V2 2026-12-29
  - **Context:** wie V1.
  - **Change:** `infrastructure/files.ts` übergibt `git log` die Elternordner statt der Dateien (Dateien im Wurzelordner einzeln).
  - **Why:** V1: 255 Pfade gegen 61 ms mit drei Ordnern.
  - **Hypothesis:** Die Pfadzahl kostet die Zeit, nicht das Lesen der Dateien.
  - **Expected (before the test):** unter 150 ms, nahe den 61 ms von `git log` allein.
  - **Result:** 111, 80, 95, 77, 63, 83 ms. Die 50 ms aus §3.4 bleiben verfehlt, weil `git log` allein schon rund 60 ms braucht; Antwort 50 147 Bytes.
  - **Decision:** adopted. Kein Index nötig; für eine Seite reicht es. Für die Zeile auf der Projektkarte gilt: je Karte ein Aufruf, nur für sichtbare Karten.
  - **Evidence:** `apps/hub/src/features/project-memory/infrastructure/files.ts` (Kommentar mit beiden Zahlen), Tests `apps/hub/test/features/project-memory/read-memory.test.ts`.
