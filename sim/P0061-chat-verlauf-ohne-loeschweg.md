---
id: P0061
title: Der Chat-Verlauf hat keinen Löschweg und trägt Fragmente als Namen
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0061: Der Chat-Verlauf hat keinen Löschweg und trägt Fragmente als Namen

**Suspected cause:** Die Verlaufsleiste der Chat-Fläche war absichtlich lesbar gebaut („hier wird nie
gelöscht“), deshalb gibt es keinen Weg, ein Gespräch loszuwerden. Die Namen stammen aus der ersten
Frage (`title_source=auto`) und lesen sich wie angeschnittene Sätze („Na du alter Fisch“, „Jo qas gegt“).

## Attempts

- V1 2026-12-29
  - **Context:** 14 Gespräche des Chat-Arbeitsplatzes einzeln gelesen (FreeHand). Drei heißen identisch,
    zwei sind leere Fehlversuche, sechs sind Begrüßungsfragmente.
  - **Change:** ✕ an jeder Verlaufszeile mit Nachfrage in der Zeile („Wirklich löschen?“ / Löschen /
    Behalten); Verlauf und Löschen in `application/history-store.ts` ausgelagert; ein neu angelegtes
    Gespräch erscheint sofort in der Liste; alle 14 Namen auf kurze Sachnamen gesetzt
    (`title_source=manual`, bleibt vor dem Titel-Verschreiber sicher)
  - **Why:** Der Chat ist für Menschen ohne Technikwissen; ein Verlauf ohne Löschen und mit Satzfragmenten
    ist weder aufräumbar noch wiederfindbar
  - **Hypothesis:** Es fehlt nur die Oberfläche — der Hub kann längst löschen (`DELETE /api/sessions/:id`)
  - **Expected (before the test):** Browser: ✕ -> Nachfrage -> Gespräch weg (Liste, Datenbank, Worktree);
    „Behalten“ lässt alles stehen; kein Gespräch verschwindet ohne die zweite Bestätigung
  - **Result:** Erwartung teils falsch. Der erste Löschversuch schlägt fehl: `deleteNow` lehnt jede Sitzung
    ab, die im Hintergrund noch lebt (409, „erst stoppen, dann löschen“) — auch eine längst fertige
    Chat-Sitzung. Die Fläche schließt jetzt zuerst und löscht danach; erst dann verschwindet das Gespräch
    (DB-Zeile, Worktree und Sitzungsordner sind weg). Zweiter Fund: die Liste zeigte ein neu angelegtes
    Gespräch erst nach dem Neuladen. Dritter Fund: das ✕ wanderte in eine eigene Zeile, weil die
    Sitzungszeile mit `flex-basis: auto` die ganze Leiste füllte — elastische Basis (0) hält sie nebeneinander.
  - **Decision:** Löschen im Chat = schließen + löschen, Nachfrage in der Zeile statt Dialog (auf dem Handy
    verdeckt jeder Dialog die Eingabe). Umbenennen über `POST /api/sessions/:id/meta`, weil es
    `title_source=manual` setzt; die Zeitstempel der Gespräche danach aus den Ereignissen zurückgesetzt,
    sonst steht die ganze Liste auf „gerade eben“.
  - **Evidence:** 20 gezielte Tests `apps/pwa/test/features/chat/conversation.test.ts` grün; Typecheck,
    Lint, check:i18n, check:max-lines (395/298 Zeilen), check:arch, check:di grün. Live am laufenden Hub
    gespielt: neues Gespräch angelegt → ✕ → Nachfrage → „Löschen“ → Liste 15→14, „Sag nur“ weg,
    `sessions`-Zeile 0, `data/worktrees` und `data/sessions` ohne die Id; „Behalten“ ließ 14 Zeilen stehen.

## Offen

Das volle Gate läuft erst in der Pull-Request-Pipeline; kein breiter lokaler Lauf.
