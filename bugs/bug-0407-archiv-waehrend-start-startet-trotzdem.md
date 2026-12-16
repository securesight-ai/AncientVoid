---
id: BUG-0407
slug: archiv-waehrend-start-startet-trotzdem
status: done
severity: S2
area: server
instance: dev
commit: "27c002536"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1344"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Review PR #1319 (Agent)"
---

# BUG-0407 — Archiv während `starting`: der Agent läuft danach trotzdem los

## Gesehen

Wird eine Session archiviert, während sie noch `starting` ist (der Start des Adapters steht aus),
antwortet das Archiv mit `{stopped, archived:true}` — kurz darauf läuft der Adapter los: die Session
endet `working` + `archived:true`, obwohl sie beendet und aus dem Archiv heraus unsichtbar sein sollte.
Bei einem spawnden Adapter scheitert `POST /api/sessions` mit „illegal session transition stopped → error“,
ohne `session.start_failed`.

## Erwartet

Der Start, der nach dem Abbruch fertig wird, bleibt beendet: Endzustand `stopped` + `archived:true`,
kein `session.started`, der frische Handle wird entsorgt, kein zweiter Schreiber im Checkout.

## Repro

SessionManager (`createSessionManager`), Adapter im Prozess, dessen `start()` offen gehalten wird.

1. Direkt-Session anlegen (`manager.create`), bis zum Aufruf von `start()` warten.
2. `manager.archive(id, true)` → `{ status: "stopped", archived: true }`.
3. `start()` auflösen bzw. abbrechen lassen.

**Ergebnis nach Schritt 3:** `manager.get(id).status === "working"` (Archiv-Kennzeichen bleibt
`true`), Event `session.started`; im Ablehnungsfall wirft `create` „illegal session transition
stopped → error“.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hub, Wegwerf-Datenordner) |
| Commit | `27c002536` |
| Node-Version | 25 |
| Adapter | Fake-Adapter im Prozess (`workplace-mode.test.ts`) |
| Repro-Weg | Test |

## Logs

```text
session stopped { sessionId: '…', adapter: 'p400' }
session started { sessionId: '…', adapter: 'p400' }      ← nach dem Stop
AssertionError: expected … to match object { status: 'stopped' } / received "status": "working"
Error: illegal session transition stopped → error (…)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/workspace/workplace-mode.test.ts -t "BUG-0407"` | rot (2 Fälle) |

## Eingrenzung

`apps/hub/src/features/sessions/application/start-session.ts` — `launchAdapter` setzt nach
`await start()` blind `working`/`idle` und sendet `session.started`; im Fehlerzweig `error`.
BUG-0390 (#1319) stoppt die Session in `starting` zwar (ohne Handle, nur Abbruchsignal), aber der
ausstehende Start wertet das Signal nicht aus.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix`

## Fix (16.12.2026)

Ursache: `apps/hub/src/features/sessions/application/start-session.ts:264-277` (`launchAdapter`) —
nach `await start()` wurde blind `working`/`idle` gesetzt und `session.started` gesendet; das
Abbruchsignal eines Stops/Archivs während `starting` (ohne Handle) blieb unbeachtet. Der
Fehlerzweig setzte danach `error` über den Endzustand.

Änderung: Nach dem Setzen des Handles entsorgt ein abgebrochenes `session.abort.signal` den
frischen Handle per `adapter.stop`; Status, `session.started` und der Zähler entfallen. Der
Fehlerzweig kehrt nach Abbruch still zurück (kein `error`, kein `session.start_failed`). Heilt
auch manuellen Stop und Park während `starting`. Kein Contract, keine Route geändert.

Test: `apps/hub/test/features/workspace/workplace-mode.test.ts` — „BUG-0407: Archiv während
`starting`“ (2 Fälle: Start löst auf / Start scheitert wie ein getöteter Spawn). Rot ohne Fix
(`status: working` statt `stopped`; `illegal session transition stopped → error`), grün mit Fix.
Kein bestehender Test angepasst.

Gates: workplace-mode (19), session-manager-lifecycle, archive, p101-session-use-cases grün;
`npm run lint`, `npm run typecheck` grün; pre-push (Lint, Typecheck, check:arch, check:di) grün.

PR: [#1346](https://github.com/securesight-ai/AncientVoid/pull/1346)
