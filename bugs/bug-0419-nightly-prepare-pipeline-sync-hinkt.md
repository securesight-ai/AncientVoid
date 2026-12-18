---
id: BUG-0419
slug: nightly-prepare-pipeline-sync-hinkt
status: done
severity: S2
area: ci
instance: ci
commit: "29b2af68a"
epic: "EPIC-P112"
created: 2026-12-18
reporter: "Agent (T112.122)"
---

# BUG-0419 — Nightly `prepare` scheitert, weil `ci/full-suite` hinter main liegt

## Gesehen

Drei der letzten sechs Nightly-Läufe (16.12. 16:07, 17.12. 11:21, 17.12. 20:47 UTC) brechen in
`prepare` ab: „ci/full-suite (…) liegt hinter main (…) — Pipeline-Sync nicht erfolgt“. Auto-Merges
mit `GITHUB_TOKEN` lösen kein push-Ereignis aus (BUG-0372), der Cron von `pipeline-sync` läuft
gedrosselt (Läufe im Abstand von Stunden). Das Warten von 90 s reicht dann nicht.

## Erwartet

Der Nightly testet den aktuellen main-Stand, ohne vom Takt eines anderen Workflows abzuhängen.

## Ursache und Behebung

`resolvePipeline` wartete nur. Mit `catchUp` zieht es den Testbranch einmal selbst per
Fast-Forward nach (`syncPipeline`, gleiche Regel wie `pipeline-sync`); ein divergierter Branch
scheitert weiter laut. `prepare` bekommt dafür `contents: write`. Test: `scripts/ci-pipeline.test.mjs`.

## Nicht Teil dieses Fehlers

Die übrigen Ausfälle (k8, e2e-shards, vitest-full am 16./17.12.) sind Produkt-/Testfragen und
werden getrennt zugeordnet (T112.122).
