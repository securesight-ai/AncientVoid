# 0169: E2E läuft im Nightly, nicht mehr in PRs nach main

- **Status:** accepted (Nutzerentscheid 27.12.2026)
- **Ersetzt:** [ADR-0134](0134-e2e-im-pr-gate-fuer-oberflaechen-prs.md) für PRs nach `main` und `integration/**`
- **Date:** 2026-12-27
- **Evidence:** [P0007](../../sim/P0007-pr-pipeline-wartet-auf-e2e.md)

## Context

ADR-0134 hat die E2E-Shards auf Oberflächen-PRs zum Required Check gemacht, weil der Nightly Ende
November tagelang rot war und 81 PRs ohne Spec-Lauf auf `main` kamen. Die Messung vom 27.12.2026:

| Größe | Wert |
|---|---|
| PR-Lauf mit E2E (grün, n=31) | Median 36,2 min, p95 54,6 min |
| PR-Lauf ohne E2E (grün, n=37) | Median 2,5 min, p95 9,6 min |
| Anteil der E2E-Shards an den Runner-Minuten (80 Läufe) | 4724 von 5080 min (93 %) |
| Rote E2E-Shards im Nightly, letzte 20 Läufe (20.–27.12.) | 1 (22.12.) |

## Decision

- E2E läuft für `main` im Nightly (`nightly.yml`, zweimal täglich, 4 Shards) und nicht mehr in PRs
  nach `main` oder `integration/**`.
- Auf `release/**` (Push und PR) bleibt E2E in `ci.yml`; `release-gate` verlangt `e2e-pr` weiter.
- Das Ruleset `main-gate` bleibt unverändert: ein übersprungener Job erfüllt den Required Check.
- Wer Oberfläche oder Abläufe ändert, fährt die betroffene Spec vor dem PR lokal (Skill `gates`).

## Consequences

- PRs warten nur noch auf `verify`.
- Ein Spec-Fehler fällt bis zu einem halben Tag später auf und steht dann schon auf `main`. Das
  Sicherheitsnetz ist `nightly-bugs.yml`: ein roter Lauf legt ein Ticket an.
- Wiedervorlage, wenn der Nightly wegen E2E zwei Läufe in Folge rot ist oder rote E2E-Tickets länger
  als einen Tag offen bleiben. Dann liegt wieder die Lage vor, die ADR-0134 ausgelöst hat.
