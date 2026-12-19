---
id: BUG-0425
slug: review-isolation-quelle-frist
status: done
severity: S4
area: hub
instance: ci
commit: "2f9da8681"
forge: ""
epic: "EPIC-P117"
created: 2026-12-19
reporter: Agent (PR #1468)
---

# BUG-0425 — `review-isolation.integration.test.ts` wartet nur 10 s auf die Quell-Session

## Gesehen

Im PR-Gate von #1468 war `verify` rot: `review-isolation.integration.test.ts > Isoliertes Ziel der Zweitmeinung … technisches Ziel ist Einmal-Session …` — `AssertionError: expected false to be true` in `review-isolation.support.ts:295` (`quelle()`), die Quell-Session erreichte `idle`/`parked` nicht in 10 s (Lauf 50485855620).

## Erwartet

Der Test besteht unabhängig von der Last auf dem Runner.

## Repro

Nur im CI-Lauf gesehen; Integrationstest, über PWA oder `hubctl` nicht erreichbar. Lokal nicht reproduziert.

**Häufigkeit:** einmalig

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/sessions/review-isolation.integration.test.ts` | grün lokal, im CI einmal rot |

## Eingrenzung

Die Fristen von 8–10 s in `quelle()`, `zugende()` und dem Neustart-Poll ist unter voller Parallel-Last (760 Testdateien) zu knapp, ein Produktfehler ist nicht erkennbar. Fix im Test: überall 30 s, wie bei BUG-0423.
