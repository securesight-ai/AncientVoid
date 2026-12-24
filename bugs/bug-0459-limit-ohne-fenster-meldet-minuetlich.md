---
id: BUG-0459
slug: limit-ohne-fenster-meldet-minuetlich
status: done
severity: S3
area: server
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1723"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0459 — Ein Limit ohne Freigabezeit meldet dieselbe Unterbrechung bei jedem Heartbeat

## Gesehen

Nennt der Provider keine Freigabezeit, schreibt der Hub bei jeder minütlichen Prüfung erneut `session.recovery_blocked`.

## Erwartet

Eine Unterbrechung wird einmal gemeldet.

## Repro

1. Session in ein Provider-Limit ohne Zeitangabe laufen lassen.
2. Einige Minuten warten.
3. Ereignisse der Session ansehen.

**Ergebnis:** die Meldung wiederholt sich, solange die Session unterbrochen ist.

**Häufigkeit:** immer

## Logs

```text
kein Auszug; Beleg ist der Test, der ohne die Änderung rot ist
```

## Tests

`apps/hub/test/features/sessions/limit-auto-resume.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/hub/src/features/sessions/application/session-recovery.ts`

## Behebung

Vor dem Melden prüft der Hub, ob nach der Unterbrechung schon ein `session.recovery_blocked` steht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
