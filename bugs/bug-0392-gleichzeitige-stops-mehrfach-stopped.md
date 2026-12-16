---
id: BUG-0392
slug: gleichzeitige-stops-mehrfach-stopped
status: open
severity: S3
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1310"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0392 — Gleichzeitige Stops erzeugen mehrfach `session.stopped`

## Gesehen

Drei gleichzeitige `POST /api/sessions/:id/stop` liefern dreimal `200 {"ok":true}`
und schreiben 3 × `session.stopped` ins Journal: dreifacher `adapter.stop`,
dreifacher Teardown, dreifaches Hochzählen von `sessions_stopped`. Stop + Löschen
gleichzeitig ist korrekt (1 × `session.stopped`, Löschen 409).

## Erwartet

Genau ein `session.stopped` je Sitzung, unabhängig davon, wie viele
Stop-Anfragen gleichzeitig eintreffen.

## Repro

TestHub aus `e2e/support/hub.ts`, Adapter dummy.

1. Laufende Session anlegen und starten.
2. Drei `POST /api/sessions/:id/stop` parallel absetzen (`Promise.all`).
3. `session.stopped` in `events.jsonl` der Session zählen.

**Ergebnis nach Schritt 2:** dreimal `200 {"ok":true}`.
**Ergebnis nach Schritt 3:** 3 × `session.stopped`.

**Häufigkeit:** immer (3/3 Läufe)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (TestHub aus `e2e/support/hub.ts`, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | dummy |
| Repro-Weg | HTTP gegen den TestHub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
stop ×3  [200 ok, 200 ok, 200 ok]   stoppedEvents 3
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/features/sessions/` (keine eigene `SessionHalt`-Testdatei) | kein Fall „Stop mehrfach gleichzeitig“ |

Ohne Fix rot müsste ein Hub-Test zur `SessionHalt`-Einheit — „Drei gleichzeitige
Stops erzeugen genau ein `session.stopped`“; als neue Datei
`apps/hub/test/features/sessions/session-halt.test.ts` neben den
Interrupted-Integrationstests vorzuschlagen.

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/application/session-halt.ts:60-64`
— `stop` setzt ohne Ketten- und ohne Statusprüfung sofort `stopping`;
`sessions-service.ts:304` ruft `halt.stop` direkt statt über die
pro-Session-Kette (`chainWork`), die Steer/Löschen/Archiv serialisiert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
