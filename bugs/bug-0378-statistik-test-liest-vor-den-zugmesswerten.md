---
id: BUG-0378
slug: statistik-test-liest-vor-den-zugmesswerten
status: done
severity: S3
area: server
instance: dev
commit: "4f3927b7"
forge: ""
epic: ""
created: 2026-12-14
reporter: "Agent (verify auf PR #1190 und #1199)"
---

# BUG-0378 — `statistics/routes.test.ts` fragt den Bericht ab, bevor die Zug-Messwerte geschrieben sind

## Gesehen

`apps/hub/test/features/statistics/routes.test.ts > GET /api/statistics (EPIC-P56) > meldet eine
beendete Dummy-Session mit Schnitt, Zug- und Token-Zahlen` schlug in CI wiederholt fehl mit
`AssertionError: expected [] to have a length of 1 but got +0` (Zeile 89, `report.turns`).
Lokal grün; die betroffenen PRs änderten nur die PWA.

## Ursache (belegt)

`session-emit.ts` schreibt die Zug-Messwerte nach `session.turn_end` ohne darauf zu warten
(`void this.deps.recordTurnMetrics(...)`, gewollt: das Zugende wartet nicht). Der Test wartete
nur auf `status === "idle"`. Unter Last war `turn_metrics` beim ersten Bericht noch leer, und
der Bericht wird danach 5 s aus dem Cache bedient.

## Fix

Der Test wartet vor dem ersten Abruf, bis die Messwerte der Session vorliegen. Keine Frist des
Produktivcodes geändert, kein Sleep. Gleiche Fehlerklasse wie BUG-0377.
