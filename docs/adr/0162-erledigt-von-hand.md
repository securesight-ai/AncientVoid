# ADR-0162 — „Erledigt“ von Hand: Zustand, Ereignisse und Route

Status: vorgeschlagen und umgesetzt (24.12.2026, EPIC-P123 T123.4; Abnahme ist das Menschen-Gate am Epic-Ende) · Bezug: [EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md) Entscheidung 1, AC-P123-5, 8, 10 · ADR-0074, ADR-0146, ADR-0158.

## Kontext

Eine Session kann mehrere PRs tragen, ein Epic mehrere Sessions. Darum setzt ein Merge kein
„Erledigt“ (EPIC-P123, Entscheidung 1 des Nutzers vom 23.12.2026). Vorher gab es an der Session
von Hand nur archiviert, angeheftet und den Titel. „Erledigt“ fehlte; die Liste sagte „Wartet auf
dich“, obwohl die Arbeit gemergt war (T114.10).

## Entscheidung

1. **Zustand.** `SessionRecord` trägt additiv `doneAt` (ISO-8601 UTC, `null` = nicht gesetzt) und
   `doneBy` (Label des Tokens, das gesetzt hat). Die Werte stehen in der Tabelle `session_done`
   (Migration 48) und damit in jedem Persistieren der Session — wie `session_efforts`
   (ADR-0158) eine eigene Tabelle, damit die CREATE-Zeile von `sessions` im Schema-Snapshot
   unverändert bleibt. Mit dem Löschen der Session verschwindet die Zeile.
2. **Ereignisse im Journal.** `session.done_set` und `session.done_cleared` tragen `doneAt`,
   `actor` und bei einem neuen Auftrag `reason: "new_prompt"`. Das Journal ist die Quelle, die
   Zeile im Snapshot der Stand; nach einem Neustart liest der Hub denselben Wert (K7). Es gibt
   keinen zweiten Schreiber: Setzen und Aufheben laufen in der Kette der Session, bei einer
   Session ohne laufenden Prozess über den Kaltpfad (`appendCold`).
3. **Wer schreiben darf.** Nur Menschen-Token setzen und heben auf; die Flotte handelt für einen
   Menschen wie beim Archivieren. Die neue Policy-Operation `sessions.done` lässt ein
   Agenten-Token bis zur Route (`approve`), wo es abgewiesen wird (403): der Versuch steht als
   `session.done_denied` mit dem Akteur im Journal (AC-P123-10), statt still an der Policy zu
   scheitern. Bridge-, Begleit- und Display-Token erreichen die Route nicht.
4. **Route.** `POST /api/sessions/:id/done` mit `{ done: boolean }` neben `/archive` in
   `session-mutate.routes.ts`: 200 mit dem Datensatz, 400 bei anderem Körper, 404 ohne Session.
5. **Neuer Auftrag hebt auf.** Jeder Prompt, der ins Journal der Session kommt (`session.prompt`,
   Naht `SessionPrompt.emit`), hebt „erledigt“ vorher auf: Start, Folgeauftrag, Steer mit Text,
   Wiederaufnahme mit Fortsetzungstext und ein freigegebener Agenten-Prompt. Parken, Stoppen,
   Wiederaufnahme ohne Text, Tool- und Budget-Freigaben und eine Manifest-Freigabe schreiben
   keinen Prompt und lassen den Zustand stehen. Hintergrundläufe und Zugenden heben ihn nicht auf
   — sie gehören zum Auftrag, der schon lief.
6. **Archivieren und „Erledigt“ sind unabhängig.** Keins ändert das andere.

## Folgen

- Additive Vertragsänderung (`doneAt`, `doneBy`, `sessions.done`); alte Datensätze, Clients und
  Zeilen bleiben gültig. Migration 48 ist rein additiv.
- Die Knöpfe und das Etikett in der PWA kommen mit T123.5.
- Der Versuch eines Agenten wird nicht genehmigt, sondern abgewiesen; es entsteht kein Antrag.
- Verworfen: eine Spalte an `sessions` (hätte die Hauptversion gehoben, siehe
  `docs/releases.md`); ein Abweisen in der Policy (hinterließ keinen Journal-Eintrag).
