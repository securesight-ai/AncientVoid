---
id: P0063
title: Kopf und Eingabe der Session sind überladen: neun Zeilen über dem Gespräch, lose Knöpfe darunter
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: [0185]
skills: []
superseded_by:
---

# P0063: Kopf und Eingabe der Session sind überladen: neun Zeilen über dem Gespräch, lose Knöpfe darunter

**Suspected cause:** Jede neue Angabe bekam über Monate eine eigene Zeile. Niemand hatte festgelegt, was immer sichtbar sein muss und was auf Nachfrage reicht. In der Eingabe standen Emoji, Textknöpfe und Rahmen verschiedener Bausteine nebeneinander.

## Attempts

- V1 2026-12-29
  - **Context:** Claude Opus 5.6, Chromium, Test-Hub mit Attrappen. Ausgangslage auf main (f3e60a6ff) bei 412 × 915 gemessen, Session mit To-do-Liste: Der Verlauf beginnt bei 215 px, die Eingabe belegt 198 px.
  - **Change:** Ein Kopf mit einer Zeile (Ring, Titel, laufender Punkt, Ansichten), alles Weitere aufgeklappt (ADR-0185); derselbe Kopf im einfachen Chat. Eingabe als eine Karte mit Linienzeichen, Schalter für die Zustellung und rundem Senden-Knopf.
  - **Why:** Nutzerwunsch vom 29.12.2026: Der obere Teil sei überladen und sehe billig aus; danach dasselbe für die Eingabe.
  - **Hypothesis:** Wenn nur Zustand, Fortschritt, Titel und Ansichten stehen bleiben, wird es ruhig, ohne dass eine Funktion fehlt.
  - **Expected (before the test):** Der Verlauf beginnt am Handy bei höchstens 80 px. Die Eingabe passt bei 360, 390 und 412 px in eine Knopfreihe. Jeder Eintrag des Funktionsinventars bleibt in höchstens drei Tipps erreichbar.
  - **Result:** Der Verlauf beginnt bei 64 statt 215 px und ist 641 statt 493 px hoch; die Eingabe belegt 202 statt 198 px. Eine Knopfreihe bei 360, 390 und 412 px; bei 360 px zeigt der Schalter nur die Zeichen, und bei 390 und 412 px sind die Werkzeuge 38 statt 44 px breit. Das Funktionsinventar ist am Handy grün. Ein Eintrag braucht vier Tipps, weil er zwei Wege prüft (Kopf und Bericht). Die Tests fanden zwei echte Fehler im neuen Kopf: Das Menü „Mehr“ lag hinter der Eingabe, und am Zugende verrutschte ein offenes Menü. Beide sind behoben. Nicht auf einem echten Handy geprüft.
  - **Decision:** adopted.
  - **Evidence:** docs/adr/0185-ein-kopf-eine-zeile.md, e2e/specs/layout.spec.ts, e2e/specs/funktionsinventar.spec.ts, e2e/specs/kopf-einklappen.spec.ts
