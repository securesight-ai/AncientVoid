---
id: BUG-0316
slug: kontext-nach-omp-verdichtung
status: done
severity: S2
area: adapters, contracts, pwa, core
instance: dev
commit: "6c77fe10"
forge: "https://github.com/securesight-ai/AncientVoid/issues/597"
epic: ""
created: 2026-11-30
reporter: "Nutzerbericht"
---

# BUG-0316 — Die Kontextanzeige bleibt nach OMP-Compaction stehen

## Gesehen

Der Nutzer meldete einen vollen Kontext in einer OMP-Session mit
`zhipu-coding-plan/glm-5.4`. Der Chat zeigte keinen Fortschritt der Verdichtung.

## Repro und Ursache

Der ACP-Testharness meldet 170 von 180 Tokens, den nativen Start und das
erfolgreiche Ende einer OMP-Compaction und anschließend die Zugstatistik.
Vor der Änderung verwirft der ACP-Adapter die beiden OMP-Notifications.
Die Projektion behält die 170 Tokens oder übernimmt später die kumulierte
Eingabe eines Zugs. Beide Werte können nach der Verdichtung veraltet sein.

## Dieselbe Ursache bei anderen Harnesses

Der Nutzer fragte, ob die Anzeige bei allen Harnesses stimmt. Die Prüfung
an Journalen und Rohmitschnitten dieses Hubs ergab:

- Claude: Fünf echte Verdichtungen standen als `claude: system/compact_boundary`
  ohne Bedeutung im Journal. Die Messung von vorher blieb stehen.
- Claude, Cursor, Codex Exec: Ohne Messung je Aufruf übernahm die Anzeige
  die Zugsumme als Füllung.
- Pi: Das Ende einer gelungenen Verdichtung ließ die alte Messung stehen.
- Pi: Eine abgebrochene Antwort mit 0 Eingabetokens setzte die Füllung auf 0.

## Erwartet

Der Chat zeigt Start und Ergebnis. Ein erfolgreicher Abschluss ohne neue
Messung verwirft die alte Füllung. Bei den nächsten 45 von 180 gemeldeten
Tokens zeigt die PWA 25 %, auch nach einem Reload. Ein fehlgeschlagener
Lauf behält die letzte Messung. Siehe [ADR-0135](../docs/adr/0135-kontext-nach-nativer-verdichtung.md).

## Tests

- `packages/adapters/acp/test/adapter.test.ts`
- `packages/adapters/claude/test/normalize.test.ts`
- `apps/pwa/test/features/session/event-filter.test.ts`
- `packages/core/test/modules/sessions/token-totals.test.ts`
- `apps/pwa/test/features/session/run-stats.test.ts`
- `e2e/specs/harness.spec.ts`
