---
id: BUG-0392
slug: gleichzeitige-stops-mehrfach-stopped
status: done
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

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/features/sessions/application/session-halt.ts:60-64` — `stop`
setzte ohne Ketten- und ohne Statusprüfung sofort `stopping` und rief jedes Mal
`adapter.stop` + Teardown + `session.stopped` auf; `sessions-service.ts:304` rief ihn
direkt statt über die Pro-Session-Kette.

**Änderung:** `SessionHalt.stop` holt den Anspruch (`stopping`) über `chainWork`
(dieselbe Kette wie Steer/Löschen/Archiv) und meldet bei `stopping`/`stopped`
`{ ok: true }` ohne zweiten Teardown. Der Teardown selbst läuft außerhalb der Kette:
ein gleichzeitiges Löschen muss `stopping` noch sehen (409 „wird gerade gestoppt“),
und die Kette darf nie auf sich selbst warten. Aufrufer, die bereits in der Kette
laufen (`archiveNow`, `deleteNow`, Steer „stop“) und `shutdown` nutzen das neue
`stopNow` (ohne Kette, gleicher Anspruch). Verdrahtung in `sessions-service.ts`.

**Test:** neu `apps/hub/test/features/sessions/session-halt.test.ts` (Naht wie die
Route: `manager.stop` über `createSessionManager`, Adapter-Stop hinter einem Gate).
- „drei gleichzeitige Stops …“ — rot ohne Fix (`expected 3 to be 1` bei
  `stopCalls.count`), grün mit Fix.
- „nach einem abgeschlossenen Stop …“ — ohne Fix Timeout (zweiter Stop warf
  illegalen Übergang `stopped → stopping`), grün mit Fix.
- Kontrolle „Stop und Löschen gleichzeitig“ — genau ein `session.stopped`, Löschen
  mit 409-Hinweis; vor und nach dem Fix grün.

**Gates:** `npx vitest run` auf die neue Datei plus 9 Nachbardateien (68 Tests grün),
`npm run lint`, `npm run typecheck`, `npm run check:arch`, `npm run check:di` grün.
Keine bestehende Testdatei angepasst.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1318
