# ADR-0157 — Session-Nebenstatus: Background Task, Sub-Agents, Cron

Status: angenommen (EPIC-P100 T100.1, 21.12.2026) · Bezug: [EPIC-P100](../../epics/EPIC-P100-session-nebenstatus.md), ADR-0074/0076 (Activity-Register), ADR-0099 (Lease externer Jobs), P41 (Automationen), P43 (StatusDot).

## Kontext

Eine Session-Karte zeigt „bereit“, obwohl ein registrierter Hintergrundjob läuft, ein Subagent arbeitet oder ein Cron für später geplant ist. Der Hauptstatus bleibt wahr (der Hauptzug tut nichts); es fehlen **zusätzliche** Signale.

## Entscheidung

1. **Projektion, kein neuer Zustand.** Der Nebenstatus wird bei jeder Lesung aus drei vorhandenen Quellen abgeleitet (`deriveSideStatus` in `@ancientvoid/contracts`) und nie gespeichert (K7: aus JSONL, Register und Automationen rekonstruierbar). Der Hauptstatus (`SessionStatus`) bleibt unverändert.
2. **Drei Arten, feste Priorität** `background` > `subagents` > `cron`; alle aktiven Arten bleiben sichtbar:
   - `background`: Register-Einträge der Art `job` (und externe `tool`-Einträge), nicht abgelaufen. Provider-Werkzeuge des laufenden Zuges (`tool:`-Ids, Quelle `provider`) zählen nicht. Eine **unbekannte** Art bleibt sichtbar (`unknownKind`), sie wird nie still verworfen.
   - `subagents`: Register-Einträge der Art `agent` sowie Kind-Sessions (`parentSessionId`) im Status `working`, `waiting_approval` oder `starting`.
   - `cron`: Automationen mit **klarem** Session- oder Projektbezug, die laufen oder deren nächster Termin in der Zukunft liegt. Ohne Bezug erscheint nichts.
3. **TTL unverändert.** Externe Aktivitäten ohne Lebenszeichen länger als `EXTERNAL_ACTIVITY_TTL_MS` (ADR-0074/0076) gelten nicht als laufend. Die Projektion dupliziert die Frist nicht, sie nutzt dieselbe Konstante.
4. **Art im Register.** Der Registereintrag trägt die Art des Berichts (`kind`); das Ereignis `session.activity_begin` führt sie als `activityKind` (das Payload-Feld `kind` ist die Ereignisart). Einträge von vor diesem ADR haben keine Art und zählen als `background`.
5. **Form ohne Farbe.** Jede Art hat ein eigenes CSS-Token **und** Form und Label (P43): ohne Farbe bleiben die drei unterscheidbar. Die Karte zeigt höchstens drei Art-Marken; die einzelnen Stories stehen in der einklappbaren Sektion „Nebenläufe“ (zugeklappt ab zwei Stories).

## Folgen

- `SideStatus` ist ein abgeleitetes Lesemodell an Session-Liste/Detail; kein neues Schreibrecht, keine neue Quelle.
- Kleine Nutzlast: Stories sind auf 200 begrenzt (K5).
- Tests: `packages/contracts/test/sessions/side-status.test.ts`, Register-Test zur Art, später E2E `e2e/specs/session-side-status.spec.ts`.
