---
id: BUG-0408
slug: reparatur-holt-archivierte-zurueck
status: done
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
- [x] `bugfix`

## Fix (16.12.2026)

Ursache: `apps/hub/src/features/sessions/application/resume-session.ts:317` (`repairNow`) rief
`continueStopped` ohne Blick auf `archived`; `session-recover-one.ts:138` und
`session-heartbeat.ts:49` planten die automatische Wiederaufnahme auch für Archivierte.

Änderung: Reparieren lehnt mit `ARCHIVED_DETAIL` ab (ablehnen statt automatisch aus dem Archiv
holen — das Archiv ist eine ausdrückliche Entscheidung). Recovery und Heartbeat planen für
archivierte Sessions nicht mehr ein. Kein Contract, keine Route geändert.

Test: `repair.test.ts` („BUG-0408: Reparieren einer archivierten Session startet sie nicht neu“,
inkl. Gegenprobe nach `archived:false`) und `interrupted-session.integration.test.ts` („BUG-0408:
… nach dem Neustart nicht automatisch fortgesetzt“). Rot ohne Fix (200 statt 422; `working` statt
`interrupted`), grün mit Fix. Kein bestehender Test angepasst.

Zusätzlich `session-heartbeat.test.ts` (Fake-Ports; „BUG-0408: eine archivierte, unterbrochene
Session wird nicht eingeplant — auch mit autoResumeOnLimit“ samt Gegenprobe): rot ohne die
Heartbeat-Änderung (`expected [ 'archiviert' ] to deeply equal []`).

Gates: repair, interrupted-session.integration, interrupted-status, steer-lease, limit-auto-resume,
recovery-parallel, p112-characterization-recover, session-heartbeat grün; `npm run lint`, `npm run typecheck` grün.

PR: [#1351](https://github.com/securesight-ai/AncientVoid/pull/1351)
