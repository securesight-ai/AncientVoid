# ADR-0160 — Sitzungsstand: Arbeitsstand aus Git als additives Feld der Session-Liste

Status: angenommen 26.12.2026 (auf ausdrücklichen Nutzerauftrag zum Abschluss von EPIC-P123; vorgeschlagen EPIC-P123 T123.2, 24.12.2026) · Bezug:
[EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md), ADR-0088 (main→Session-Zweig, `MainSyncEngine`),
ADR-0057 (Arbeitsort einer Session), ADR-0157 (Nebenstatus: Vorbild einer abgeleiteten Erweiterung der Liste),
PRD §9 (K5, K7, K8).

## Kontext

Anlass ist T114.10: „Wartet auf dich“ stimmte bei zwei von fünf Sessions nicht mehr, weil die Arbeit
schon gemergt war. Die Liste `GET /api/sessions` trägt heute den Ausführungszustand und den
Nebenstatus, aber nichts über den Stand der Arbeit im Git: ob Änderungen nur im Arbeitsordner
liegen, Commits vor `main` stehen oder der Arbeitsordner fehlt. Git je Session gibt es nur auf
Abruf (`checkoutState`, `MainSyncCheckResult`), nicht in der Liste.

Vier Ansprüche des Epics: Der Hub ist die eine Wahrheit, die PWA rät nichts. Die Liste wartet nie
auf eine Messung (K8). Unbekannt bleibt unbekannt. Abgeleitete Werte werden nicht gespeichert,
gemessen wird neu (K7).

## Entscheidung

1. **Vertrag additiv.** `WorkState` in `@ancientvoid/contracts` (`packages/contracts/src/sessions/work-state.ts`),
   Feld `workState` an jeder Zeile von `GET /api/sessions` und an `GET /api/sessions/:id`. Kein
   bestehendes Feld ändert Bedeutung. `WORK_STATE_NOT_MEASURED` steht an einer Session, bis die
   erste Messung eintrifft.
2. **Drei Lagen.** `measured` (Zahlen aus Git), `workdir-missing` (der Arbeitsordner existiert
   nicht), `unknown` mit Grund (`no-git`, `measure-failed`, `not-measured`). Eine nicht messbare
   Zahl ist `null`, nie 0.
3. **Kurzform (K5).** Geänderte Dateien als Zahl, bis 500 gezählt, darüber `changedTruncated`.
   Keine Dateilisten in der Liste — die bleiben bei den bestehenden Abrufen (`checkoutState`,
   Diff-Routen).
4. **Bezug der Zählung.** Auf einem Zweig: `refs/remotes/origin/<Hauptzweig>` (`base: "main"`,
   Name aus den Main-Sync-Einstellungen). Losgelöster Kopf: die Basis der Session `worktreeSha`
   (`base: "session-base"`), `behind` ist dort `null`. Ohne Bezug bleiben `ahead`, `behind` und
   `base` `null`; der Arbeitsordner wird trotzdem gezählt. **Der Hub fetchet für diese Messung
   nicht**: Gezählt wird gegen den letzten bekannten Stand des Ferns. „Gemergt“ setzt die Forge
   (T123.3), nicht Git.
5. **Messung im Hintergrund, nie im Anfragepfad.** `SessionWorkStates` (Feature `sessions`) hält
   den letzten Stand je Session im Speicher und misst über `WorkStateEngine` (Feature `workspace`;
   nur `rev-parse`, `status --porcelain`, `rev-list --count`, `symbolic-ref`). Je Session
   höchstens alle 30 s, höchstens zwei gleichzeitig. Die Liste liest nur und stößt veraltete
   Messungen an; ein Takt misst nach, auch wenn niemand liest.
6. **Fehler sichtbar.** Eine misslungene Messung lässt den letzten guten Wert stehen und trägt
   ihre Klasse in `staleError` (`timeout` beim Zeitlimit, sonst `failed`); ohne früheren Wert
   heißt die Lage `unknown` mit `measure-failed`. Jeder Git-Aufruf hat ein Zeitlimit von 10 s.
7. **Gemessen wird, was nicht archiviert ist.** Archivierte Sessions werden nicht gemessen.
8. **Kein Zustand (K7).** Der Arbeitsstand wird weder gespeichert noch ins Journal geschrieben.
   Nach einem Neustart steht „noch nicht gemessen“, bis die erste Messung eintrifft; er ist aus
   Git jederzeit neu ableitbar.

## Folgen

- PWA und hubctl lesen das Feld, ohne dass sich ein bestehendes Feld ändert. Die Ableitung des
  Etiketts (T123.5) baut darauf.
- Kosten: je Session alle 30 s höchstens sechs kurze Git-Aufrufe, gestutzt auf zwei gleichzeitige
  Messungen. Ein langsames Repository verzögert nur seine eigene Messung.
- Grenze: „vor/zurück“ ist so aktuell wie der letzte Fetch des Ferns. Ein frisch gemergter PR
  erscheint hier erst als „hinter main“, wenn `refs/remotes/origin/<Hauptzweig>` nachgezogen ist.
- Tests: `packages/contracts/test/sessions/work-state.test.ts`,
  `apps/hub/test/features/workspace/work-state-engine.test.ts` (echte Testrepos),
  `apps/hub/test/features/sessions/session-work-states.test.ts` (20 Sessions, langsamer Fake),
  `apps/hub/test/features/sessions/work-state.routes.test.ts`.

## Ergänzung T123.9 (25.12.2026): ein losgelöster Kopf zählt gegen den Hauptzweig

- **Regel 4 gilt am losgelösten Kopf anders.** Kennt der Fern einen Hauptzweig, zählt auch ein
  losgelöster Kopf gegen ihn (`base: "main"`), und `behind` steht dort ebenfalls. Die Basis der
  Session kommt aus der Zählung heraus: Eigene Commits sind die seit der Basis, die nicht im
  Hauptzweig liegen. „Zurück“ zählt dabei bis zum Hauptzweig: Die Basis geht nur von „vor“ ab,
  auch wenn der Kopf vor ihr steht. Ohne Hauptzweig bleibt die Basis der Session der Bezug
  (`base: "session-base"`, `behind` dort `null`); ohne beides ist die Zählung offen. Einen Zweig
  betrifft das nicht.
- **Anlass.** Die Prüfung an echten Sessions (EPIC-P123 T123.9): Der Arbeitsordner einer Session
  war nach dem Anlegen nur auf einen älteren Stand von `main` gewechselt. Die Zählung gegen die
  Sitzungsbasis las dessen 725 Commits als „vor main“; die Karte sagte „725 vor main“, wahr waren
  0 vor und 36 hinter `main`.
- **Unverändert:** Der Hub fetchet für die Messung nicht, Zeitlimit und Kurzform gelten wie zuvor.
- Tests: `apps/hub/test/features/workspace/work-state-engine.test.ts` (die drei Fälle „T123.9:“),
  ohne die Korrektur rot.
