---
id: BUG-0432
slug: handover-lead-test-feste-frist
status: done
severity: S4
area: hub
instance: ci
commit: "861e078d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1562"
epic: "EPIC-P117"
created: 2026-12-21
reporter: "Architekturbewertung vom 21.12.2026 (Agent)"
---

# BUG-0432 — `handover-lead.integration.test.ts` Fall 6 liest nach festen 500 ms, bevor die Wiederaufnahme fertig ist

## Gesehen

Nightly-Lauf 50612970013 (20.12.2026, `861e078d`), Job `vitest-full`: „6 Auto-Resume-Wächter“ rot mit
`AssertionError: expected 1 to be 2`. 6033 andere Tests grün.

## Erwartet

Der Test ist unabhängig von der Geschwindigkeit des Runners.

## Repro

Linux, jedes `fsync` per `LD_PRELOAD` verzögert, dann
`npx vitest run apps/hub/test/features/sessions/handover-lead.integration.test.ts -t "6 Auto-Resume"`.

**Ergebnis:** mit 15 ms grün, mit 40 ms und 80 ms rot, dieselbe Meldung wie im Nightly. **Häufigkeit:** manchmal in der CI.

## Ursache

Nach dem Neustart wartet der Test `settle()` ab, feste 500 ms. `SessionRecovery.schedule` beginnt den Versuch nach
250 ms; mit den Schreibzugriffen davor und danach reicht der Rest auf einer langsamen Platte nicht. Ein Testfehler, der
Hub verhält sich richtig.

## Fix

Der Test wartet mit `expect.poll` auf beide Ergebnisse (die Kontroll-Session startet ein zweites Mal, das Ziel meldet
`session.recovery_blocked`), höchstens 10 s. Die negativen Erwartungen folgen danach.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
