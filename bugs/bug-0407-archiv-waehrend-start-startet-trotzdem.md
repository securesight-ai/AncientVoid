---
id: BUG-0407
slug: archiv-waehrend-start-startet-trotzdem
status: open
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
- [ ] `bugfix` oder offen lassen
