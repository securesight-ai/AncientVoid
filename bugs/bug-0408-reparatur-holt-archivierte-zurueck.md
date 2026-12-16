---
id: BUG-0408
slug: reparatur-holt-archivierte-zurueck
status: open
severity: S2
area: server
instance: dev
commit: "27c002536"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1350"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Review PR #1318 (Agent)"
---

# BUG-0408 — Reparieren und automatische Wiederaufnahme starten archivierte Sessions

## Gesehen

`POST /api/sessions/:id/repair` auf einer archivierten, beendeten Session antwortet `ok` und startet
den Agenten neu — die Session arbeitet weiter, `archived` bleibt `true`. Ebenso nimmt der Hub-Start
eine archivierte, unterbrochene Session per automatischer Wiederaufnahme wieder auf (`working`).

## Erwartet

Archivierte Sessions bleiben beendet; wer sie wiederhaben will, holt sie ausdrücklich aus dem Archiv
(`archived:false`), danach reparieren oder fortsetzen wie zuvor.

## Repro

1. `POST /api/sessions` (Fake-Adapter), `POST /stop`, `POST /archive {archived:true}` → `stopped`.
2. `POST /repair` → `200 {ok:true}`, der Adapter erhält einen neuen Start.
3. Neustart-Fall: unterbrochene Session mit `archived:true` (Archivstand aus Zeiten vor #1319), Hub mit
   `autoResumeInterrupted` starten → Session wird fortgesetzt (`working`).

**Ergebnis:** archivierte Session läuft wieder. **Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hub, Wegwerf-Datenordner) |
| Commit | `27c002536` |
| Node-Version | 25 |
| Adapter | Fake-Adapter im Prozess |
| Repro-Weg | Test |

## Logs

```text
repair.test.ts: AssertionError: expected 200 to be 422
interrupted-session.integration.test.ts: expected … "status": "interrupted" / received "status": "working"
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Route | `apps/hub/test/features/sessions/repair.test.ts` („BUG-0408“) | rot |
| Integration | `apps/hub/test/features/sessions/interrupted-session.integration.test.ts` („BUG-0408“) | rot |

## Eingrenzung

`apps/hub/src/features/sessions/application/resume-session.ts` (`repairNow`) und
`session-recover-one.ts` / `session-heartbeat.ts` (Auto-Resume-Planung) prüfen `archived` nicht;
allein `session-steer.ts` (BUG-0391) und `approval-flow.ts` lehnen ab.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
