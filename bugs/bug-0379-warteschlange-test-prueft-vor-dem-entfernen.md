---
id: BUG-0379
slug: warteschlange-test-prueft-vor-dem-entfernen
status: done
severity: S3
area: server
instance: dev
commit: "6cdd95e5"
forge: ""
epic: "EPIC-P112"
created: 2026-12-14
reporter: "Agent (verify auf PR #1215)"
---

# BUG-0379 — Warteschlangen-Test prüft die leere Reihe, bevor der Eintrag entfernt ist

## Gesehen

`apps/hub/test/features/sessions/p112-characterization-queue-approvals.test.ts > Vormerken hält
zurück bis Zugende und sendet streng seriell` schlug in CI (PR #1215, Hub unverändert) und
mehrfach im lokalen Gesamtlauf fehl: `AssertionError: expected [ { …(7) } ] to deeply equal []`.
Einzeln lief der Test dreimal grün.

## Ursache (belegt)

Der Test wartete, bis der Adapter den zweiten Prompt bekommen hatte, und prüfte dann sofort
`sessions.queued()`. `session-queue-flow.ts` entfernt den Eintrag aber erst, **nachdem**
`steerNow` zurück ist, also nach dem Adapter-Aufruf und den folgenden Ereignis-Schreibzugriffen.
Unter Last war der Eintrag noch da.

## Fix

Der Test wartet auf die leere Reihe. Keine Änderung am Produktivcode, kein Sleep. Gleiche
Fehlerklasse wie BUG-0377 und BUG-0378.
