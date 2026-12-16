---
id: BUG-0383
slug: loeschen-laesst-anhaenge-zurueck
status: done
severity: S3
area: attachments
instance: dev
commit: "890d539dd"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1281"
epic: "EPIC-P29"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0383 — Session löschen lässt Anhänge zurück

## Gesehen

16.12.2026, live Hub. 297 Zeilen in `attachments` trugen die `session_id`
von 69 Sessions, die nicht mehr existieren. Live bestätigt: nach
`DELETE /api/sessions/<id>` zweier archivierter Sessions blieben 11 und 3
Anhänge-Zeilen, während `transcript_lines` leer war.

## Erwartet

Löschen entfernt die `attachments`-Zeilen der Session. Die Dateien unter
`<dataDir>/attachments/<sha>[.txt]` verschwinden, sobald keine Zeile sie
mehr referenziert (Inhaltsadressierung: eine `id` kann von mehreren Zeilen
geteilt werden).

## Repro

**Gesehen** über API am live Hub (Zahlen oben). Deterministischer Weg:

Voraussetzung: Temp-Hub mit Token.

1. Session anlegen.
2. Anhang an der Session speichern.
3. `DELETE /api/sessions/<id>`.
4. `SELECT count(*) FROM attachments WHERE session_id = ?` und
   `ls <dataDir>/attachments/` prüfen.

**Ergebnis nach Schritt 4:** Zähler 1, Datei `<sha>[.txt]` noch da.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | beliebig |
| Repro-Weg | API |

## Logs

```text
SELECT count(*) FROM attachments WHERE session_id IN (<gelöschte Session>);
-- vor dem Löschen: 11 bzw. 3 Zeilen (Session A / B)
DELETE /api/sessions/<id>   → 200
SELECT count(*) FROM attachments WHERE session_id = ?;   -- 11
SELECT count(*) FROM transcript_lines WHERE session_id = ?;   -- 0
-- Votum über alle Sessions: 297 Zeilen / 69 session_id ohne Session-Zeile
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/sessions/` (Session-Löschen mit Anhang) | kein Fall, der nach `DELETE` die Tabelle `attachments` prüft |
| Integration | `npx vitest run apps/hub/test/features/attachments/delete-session.integration.test.ts` | nach dem Fix grün (2 Fälle); ohne Fix rot: „expected [ '<sha>' ] to deeply equal []“ und `attachments.purgeOrphans is not a function` |

Welcher Test müsste ohne Fix rot sein? Ein Fall, der Anhang speichert, die
Session löscht und `attachments` leer sowie die Datei weg erwartet.

## Eingrenzung

`apps/hub/src/features/sessions/application/archive-session.ts:185` —
`purgeSessionSidecars` listet die Session-Tabellen auf und führt
`attachments` nicht. `apps/hub/src/features/attachments/infrastructure/attachment.store.ts`
hat keinen Löschpfad für Zeilen oder Dateien.

## Fix

`AttachmentStore.deleteSession(sessionId)` entfernt die Zeilen (`WHERE session_id = ?`)
und danach Datei und `.txt` jeder betroffenen `id`; `purgeOrphans()` tut dasselbe für
Zeilen ohne Session-Zeile und läuft einmal in `bootSessions` (Fehler nur `logger.warn`).
sessions erreicht den Pfad über den neuen Hafen `ArtifactSammler.purgeSession`
(`archive-session.ts` `deleteNow`); ein Fehler daraus wird geloggt und hält das Löschen
nicht auf. Grenze: `id` ist Primärschlüssel der Tabelle (`migrations.ts` id 14), zwei
Zeilen teilen eine `id` nicht — die Datei fällt damit mit ihrer Zeile. Die live
vorhandenen Reste räumt der Start-Aufruf beim nächsten Hub-Start.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
