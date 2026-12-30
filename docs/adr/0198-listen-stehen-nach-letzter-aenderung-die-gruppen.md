# 0198: Listen stehen nach letzter Änderung, die Gruppen nach Stand sind eine Wahl

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0079](../../sim/P0079-chat-verlauf-und-uebersicht-stehen.md)

## Context

Kai wollte in der Übersicht und im Chat eine Sortiermöglichkeit, mit dem Standard „was zuletzt geändert wurde,
steht oben“. Gemessen: Die Übersicht ordnete fest nach Gruppen (Braucht dich, Arbeitet, Angeheftet, Chat, Fertig,
Ruhig) und erst darin nach Aktivität. Projektkarten folgten Entscheidung 2 vom 23.12. (erst die höchste Gruppe).
Der Chat-Verlauf sortierte zwar nach `updatedAt`, lud aber nach einer Frage in ein bestehendes Gespräch nicht neu.
Das Gespräch blieb deshalb unten stehen.

## Decision

1. **Standard in beiden Flächen: zuletzt geändert oben.** Die Übersicht zeigt dann eine Liste über alle Gruppen,
   sortiert nach `lastActivity.at ?? updatedAt`. Projektkarten zählen allein ihre letzte Aktivität.
2. **„Nach Stand“ bleibt eine Wahl** in der Übersicht (Sitzungen und Projekte) und ist der bisherige Aufbau mit
   eigener Reihenfolge der Gruppen und der Chat-Gruppe. Entscheidung 2 gilt dort weiter.
3. **Der Chat-Verlauf kennt „Zuletzt angelegt“ als zweiten Wert.** Das ist eine feste Reihenfolge, die nicht
   springt. Er lädt nach jeder eigenen Frage und nach jeder fertigen Antwort neu.
4. **Die Wahl ist Gerätezustand** (`ancientvoid.overview.sort`, `ancientvoid.chat.historySort`). Ohne Wahl gilt
   „Zuletzt geändert“; gespeichert wird nur, was jemand gewählt hat.

## Verworfen

- **Name A–Z und Anlagedatum in der Übersicht:** kein Fall benannt; Titel sind meist der erste Satz eines Auftrags.
- **Eigene Reihenfolge im Chat-Verlauf:** am Handy bräuchte jede Zeile dafür weitere Knöpfe, also genau die Enge,
  die das ✕ in eine eigene Zeile geschoben hat. In der Übersicht gibt es sie schon („Nach Stand“).
- **„Nach Stand“ im Chat:** laufende und wartende Gespräche ändern sich ständig und stehen damit ohnehin oben.
- **Wahl über Geräte abgleichen:** bräuchte eine Hub-Spalte. Ein Fall dafür ist nicht belegt.

## Consequences

- Wer die Gruppen gewohnt ist, sieht nach dem Update zuerst die Liste. „Nach Stand“ ist einen Tipp im Kopf der
  Übersicht entfernt und bleibt dann gesetzt.
- In der Liste steht „Braucht dich“ nicht mehr eigens oben. Eine wartende Freigabe zeigt ihre Karte samt Knöpfen
  und die Glocke weiterhin. Bei Klagen ist das die Stelle zum Wiederansehen.
- E2E-Specs laufen mit der Vorgabe „Nach Stand“ (`e2e/support/fixtures.ts`), weil sie die Gruppen prüfen.
