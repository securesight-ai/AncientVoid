---
id: P0014
title: Nightly-E2E: Trace und Video jedes Tests kosten CPU und Platte
status: solved
area: e2e
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0014: Nightly-E2E: Trace und Video jedes Tests kosten CPU und Platte

**Suspected cause:** Playwright zeichnet für jeden Test Trace und Video auf, auch wenn er grün ist.

## Attempts

- V1 2026-12-27
  - **Context:** Playwright 1.65, lokale Teilmenge der Specs, 3 Paare im Wechsel
  - **Change:** Trace und Video aus
  - **Why:** größter Anteil an den geschriebenen Daten
  - **Hypothesis:** Die Aufzeichnung bremst den Lauf
  - **Expected (before the test):** unbekannt, erste Messung
  - **Result:** Wanduhr 66 → 63 s, CPU −21 %, geschrieben 87 → 14 MB
  - **Decision:** rejected: kaum kürzer, und ohne Trace und Video fehlt die Diagnose im Nightly, dem jetzt einzigen E2E-Lauf für main
  - **Evidence:** 3 Paare, Messung vom 27.12.2026
