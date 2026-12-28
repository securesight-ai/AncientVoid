---
id: P0026
title: Uebersicht zeigt am PC und Handy zu viele Knoepfe auf einmal
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0026: Uebersicht zeigt am PC und Handy zu viele Knoepfe auf einmal

**Suspected cause:** Die Kachelleiste kann einklappen, steht aber ab Werk offen und klappt beim Überfahren nicht auf. Der Kopf der Übersicht (Ansichten, Archiv, Gefunden, Filter) hat gar keinen Schalter.

## Attempts

- V1 2026-12-28
  - **Context:** PWA, PC 1440 × 900 und Handy, fünf Sessions
  - **Change:** Kachelleiste und Kopf der Übersicht ab Werk eingeklappt. Mit der Maus klappen sie beim Überfahren schwebend auf, ein Schalter klappt sie dauerhaft auf und zu.
  - **Why:** Rückmeldung vom 28.12.2026: immer noch sehr viele Knöpfe, vor allem am PC; am Handy fehlt ein Schalter
  - **Hypothesis:** Diese beiden Flächen tragen den größten Teil der dauerhaft sichtbaren Knöpfe, die selten gebraucht werden.
  - **Expected (before the test):** Kachelleiste 2 statt 15 Bedienelemente, Kopf der Übersicht 1 statt 6 (PC und Handy); Überfahren verschiebt den Inhalt um 0 px
  - **Result:** Kachelleiste 2 statt 15, Kopf 1 statt 6 Bedienelemente auf PC und Handy; Kacheln und Karten verschieben sich beim Überfahren um 0 px. Volle E2E-Suite: Nebenwirkung in der Demo gefunden (Banner über einem Knopf der Fabric-Seite, weil die Kachel höher wurde), behoben
  - **Decision:** adopted
  - **Evidence:** e2e/specs/uebersicht-einklappen.spec.ts
