---
id: P0036
title: Startdialog schreibt bei jedem Tastendruck und rendert alle Felder
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0036: Startdialog schreibt bei jedem Tastendruck und rendert alle Felder

**Suspected cause:** Synchrones Speichern und Rendern des Elternformulars bei jeder Eingabe.

## Attempts

- V1 2026-12-28
  - **Context:** Codex, Chromium, Startdialog mit langem Text
  - **Change:** Eingabe isolieren und Speichern bündeln
  - **Why:** Tastatur reagiert langsam
  - **Hypothesis:** Synchrone Arbeit pro Zeichen verzögert die Anzeige
  - **Expected (before the test):** Keine synchronen Speicherzugriffe beim Tippen, Entwurf beim Schließen vorhanden. Latenz unbekannt, erste Messung.
  - **Result:** Vorher synchron und 20,7 ms p95. Nachher keine sofortige Speicherung, zuletzt mobil 18,6 ms und Desktop 20,6 ms. Mit drei parallelen Workern einmal 72,1 ms. Starker Verzug auf dem Nutzergerät ungeklärt.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/startdialog.spec.ts, Chromium 10.000 Zeichen plus 30 Eingaben.
