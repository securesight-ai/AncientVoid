---
id: BUG-0314
slug: artex-taskstatus-timeout-fehlt
status: in-progress
severity: S2
area: contracts
instance: dev
commit: "2b336b19"
forge: "https://github.com/securesight-ai/AncientVoid/issues/590"
epic: EPIC-P93
created: 2026-11-30
reporter: agent
---

# BUG-0314 — ARTEX-Endstatus `timeout` fehlt im Contract, Funde gehen verloren

## Gesehen

Ein ARTEX-Auftrag, der im Zeit- oder Budget-Limit des Backends endet, meldet
`status: "timeout"`. Der Hub-Adapter kennt diesen Zustand nicht: die
Contract-Validierung wirft „Antwort formfremd“, und die bis dahin gesammelten
Funde gehen verloren.

## Erwartet

`timeout` ist ein abschließender Zustand wie `done` und `failed`
(ARTEX `db/tasks.go:542`, `server/engine_timeout.go`). Der Auftrag gilt als
beendet; die vorhandenen Funde bleiben sichtbar, und der vorzeitige Abbruch
wird als solcher ausgewiesen (fail loud, nicht still gedroppt).

## Repro

Voraussetzung: laufende ARTEX-Instanz (0.7.1, `~/projects/ARTEX`, Port 8087),
Login wie in `docs/pentest-seite.md` beschrieben.

1. Auftrag anlegen: `POST /api/tasks` mit `goal` ≥ 80 Zeichen, `timeout_seconds: 120`.
2. Warten bis `status` den Endzustand meldet (hier nach ~4 min).
3. `GET /api/tasks/1` mit Token.

**Ergebnis nach Schritt 3:** `{"id":"1","status":"timeout","end_reason":null,
"completed_at":"2026-11-30T20:49:12Z"}` — der Adapter wirft beim Parsen
`Task-Antwort formfremd: status`.

**Häufigkeit:** immer, sobald ein Auftrag im Limit endet (bei kurzen Limiten der Regelfall).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:8087`, Docker Compose, Per-Task-Sandbox) |
| Commit | `2b336b19` (AncientVoid), ARTEX `5bd3dd2` (0.7.1) |
| Node-Version | 22.x |
| Adapter | artex |
| Repro-Weg | API direkt (Hub-Adapter im Unit-Test nachgebaut) |

## Logs

```text
[task] created task #1 description="Smoke-Test der Sandbox-Kette." goal="Smoke-Test: ..."
[seed] task 1: target site https://example.com
[deadline] task 1 first run, deadline at 2026-11-30 20:47:51
[planner] task 1 planning… (trigger: edge)
→ Live-Antwort GET /api/tasks/1: status="timeout"
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Contract | `packages/contracts/test/scan/artex.test.ts` | nicht vorhanden |
| Unit | `packages/core/test/modules/scan/artex-backend.test.ts` | nicht vorhanden |

Der Contract-Test muss ohne Fix rot sein (Zod-Enum kennt `timeout` nicht), der
Adapter-Test ebenfalls (Timeout wirft statt die Funde zu liefern).

## Eingrenzung

`packages/contracts/src/scan/artex.ts:41` (`ARTEX_TASK_STATUSES`) und
`packages/contracts/src/scan/artex.ts:73` (`artexTaskDone`) — die Aufzählung
entspricht nicht dem tatsächlichen Statusfeld von ARTEX.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
