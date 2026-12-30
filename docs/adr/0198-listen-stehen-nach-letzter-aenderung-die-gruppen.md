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
- ~~In der Liste steht „Braucht dich“ nicht mehr eigens oben.~~ Überholt durch den Nachtrag unten.
- E2E-Specs laufen mit der Vorgabe „Nach Stand“ (`e2e/support/fixtures.ts`), weil sie die Gruppen prüfen.

## Nachtrag (30.12.2026, Abschluss-Review): Was wartet und was angeheftet ist, steht immer oben

Die erste Fassung zeigte unter „Zuletzt geändert“ nur die 15 zuletzt geänderten Sitzungen. Eine ältere Sitzung, die auf
eine Freigabe wartete, und eine angeheftete fielen dahinter, und der Hinweis auf offene Freigaben fehlte (nachgestellt:
15 von 17 Karten, beide fehlten). Seitdem gilt: Die Gruppen **„Braucht dich“** und **„Angeheftet“** stehen auch unter
„Zuletzt geändert“ zuerst und werden nicht gekürzt, in der Reihenfolge, die der Mensch unter „Nach Stand“ gewählt hat.
Darunter folgt der Rest als eine Liste nach letzter Änderung. Die Pfeile zum Verschieben der Gruppen gibt es nur unter
„Nach Stand“. Weitere Gruppen kommen nicht nach oben: Laufende Sitzungen ändern sich ohnehin ständig.

## Nachtrag (30.12.2026, P0080): „Zuletzt geändert“ heißt letzte Aktivität, nicht `updatedAt`

Nach einem Hub-Neustart stand jedes Gespräch auf derselben Zeit: Der Wiederanlauf schreibt `session.recovered`, und jedes
Systemereignis setzt `updatedAt`. Die Datensätze waren richtig, gelesen wurde das falsche Feld. Seitdem gilt für Chat-Verlauf
und Projektkarten dieselbe Zeit wie für die Sitzungskarten: `lastActivity.at`, nur ohne sie `updatedAt` (EPIC-P15 T15.6).
Die Zeile nennt die Zeit, nach der sie steht (unter „Zuletzt angelegt“ das Anlagedatum), der Tooltip Titel und beide Zeiten.

