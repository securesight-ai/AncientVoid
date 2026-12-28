---
id: P0019
title: Nightly rot durch veraltete oder zu fruehe Tests
status: open
area: e2e
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0019: Nightly rot durch veraltete oder zu fruehe Tests

**Suspected cause:** Einzelne Tests passen nicht mehr zur Oberfläche oder prüfen, bevor der Zustand erreicht ist. Seit E2E nur noch im Nightly läuft (ADR-0169), fällt das erst dort auf.

## Attempts

- V1 2026-12-28
  - **Context:** `origin/main`; Nightly-Ticket #1862 und voller lokaler E2E-Lauf
  - **Change:** `session-manager-events`: Dummy sendet ohne Ende; `drafts.spec.ts`: Token-Feld über sein Label statt den alten Platzhalter; `querformat.spec.ts`: auf die Eingabe warten statt einmal abzulesen
  - **Why:** alle drei machen den Nightly rot
  - **Hypothesis:** Testfehler, keine Produktfehler
  - **Expected (before the test):** nicht vorab eingetragen (Eintrag erst nach den Tests). Vorab benannt war nur: Eine Pause nach `create()` führt die Zeitüberschreitung bei `session-manager-events` herbei
  - **Result:** Pause von 300 ms führt die Zeitüberschreitung sicher herbei, mit Fix 7 von 7 grün. `drafts` vorher 0 von 3, nachher 8 von 8; `querformat` unter Wiederholung vorher 6 bis 7 von 8 rot, nachher 8 von 8 grün. `session.spec.ts` „Start ordnet nach Du bist dran“, früher oft rot, war auf diesem Stand 12 von 12 grün und bleibt unverändert
  - **Decision:** adopted
  - **Evidence:** dieser PR
