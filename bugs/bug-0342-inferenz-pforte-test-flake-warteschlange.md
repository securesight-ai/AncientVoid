---
id: BUG-0342
slug: inferenz-pforte-test-flake-warteschlange
status: done
severity: S4
area: core
instance: ci
commit: "1d443d3a"
forge: "https://github.com/securesight-ai/AncientVoid/issues/688"
epic: EPIC-P79
created: 2026-12-02
reporter: Agent (Review PR #674)
---

# BUG-0342 — `inferenz-pforte.test.ts`: Assertion auf leere Warteschlange direkt nach Slot-Übernahme (Flake unter Last)

## Gesehen

Lauf 46915949387 (PR #674, Stand `1d443d3a`): `verify` rot wegen `test:fast`,
eine Datei: `packages/core/test/modules/sessions/inferenz-pforte.test.ts`,
Test „hält den Endpoint für den laufenden Zug und formt den zweiten Zug zur
Warteschlange" — „expected [ { …(7) } ] to have a length of +0 but got 1".
Lokal im vollen Tier-A-Lauf einmal reproduziert (58 s, parallel zu anderen
Prozessen); 5/5 Einzel-Läufe grün. Der Branch berührt das Modul nicht.

## Erwartet

Der Test besteht unabhängig von Last: Slot-Übernahme und das Entfernen aus
der Warteschlange sind zwei Schritte; die Assertion darf nicht vor dem
zweiten laufen.

## Repro

`npx vitest run packages/core/test/modules/sessions/inferenz-pforte.test.ts`
unter CPU-Last (voller `npm run test:fast` daneben) — **nicht sicher
reproduzierbar**, Häufigkeit „selten, nur unter Last". Belegt über den
CI-Lauf und einen lokalen Lauf.

## Ursache

Zeile `expect(f.sessions.queued(b.id)).toHaveLength(0)` direkt nach
`waitFor("B hält den Platz")` — kein `waitFor` auf die leere Warteschlange.
Gleiche Klasse wie BUG-0302 (Assertion nach Recovery ohne `waitFor`).

## Logs

```
 × hält den Endpoint für den laufenden Zug und formt den zweiten Zug zur Warteschlange 180ms
AssertionError: expected [ { …(7) } ] to have a length of +0 but got 1
 Test Files  1 failed | 551 passed | 1 skipped (553)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `inferenz-pforte.test.ts` — `waitFor` auf `queued(b.id).length === 0`, dann Assertion | Fix im selben Test |

## Abschluss

Fix gemergt über PR #689 (Commit `02fe9bf7`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).
