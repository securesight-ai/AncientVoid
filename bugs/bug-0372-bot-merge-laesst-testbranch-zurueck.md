---
id: BUG-0372
slug: bot-merge-laesst-testbranch-zurueck
status: done
severity: S2
area: ci
instance: ci
commit: "34bf1515"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1013"
epic: ""
created: 2026-12-10
reporter: "Agent (Übergabe EPIC-P106, 10.12.2026)"
---

# BUG-0372 — Merges der Auto-Merge-Workflows lassen den Testbranch zurück: `pipeline-sync` startet nicht

## Gesehen

Nach drei Merges, die der Auto-Merge-Wächter durchgeführt hat (#1009, #1012, #1011, 16:22 bis
16:35 UTC), stand `ci/full-suite` weiter auf `b1edefe1`, während `main` schon `34bf1515` war. Für
keinen der drei Merges wurde ein `pipeline-sync`-Lauf erstellt. Jeder Merge durch ein Nutzerkonto
erzeugt dagegen innerhalb von Sekunden einen. `Fixes #1010` schloss die Issue nach dem
Wächter-Merge ebenfalls nicht; sie ist von Hand geschlossen.

Dasselbe Bild am 08.12.2026 nach fünf Dependabot-Merges (#937 bis #941): kein Sync. Der nächste
Nightly scheiterte deshalb in `prepare`.

## Erwartet

Jeder Merge nach `main` zieht den Testbranch nach, egal wer merged (AGENTS.md, Abschnitt CI;
`docs/ci-runbook.md`).

## Repro

Voraussetzung: Schreibrecht auf das Repo; ein PR mit Label `automerge` und grünem `verify`.

1. Der Wächter merged den PR. Der Merge-Commit hat den Autor `github-actions[bot]`.
2. `gh run list --workflow pipeline-sync.yml --limit 5`: kein Lauf für den Merge-SHA.
3. `git ls-remote origin refs/heads/ci/full-suite` gegen `git ls-remote origin refs/heads/main`.

**Ergebnis nach Schritt 3** (10.12.2026, 16:36 UTC): Testbranch `b1edefe1`, `main` `34bf1515`.
**Häufigkeit:** immer. Acht Bot-Merges seit dem 08.12.2026 (fünf über `dependabot-automerge`,
drei über `automerge`), null Syncs. Ein anschließender `gh workflow run pipeline-sync.yml` stellte
den Testbranch in 20 Sekunden gleich (Lauf 48596164984).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions |
| Commit | `main` = `34bf1515` |
| Node-Version | — |
| Adapter | — |
| Repro-Weg | `gh run list`, `git ls-remote` |

## Logs

```text
gh run list --workflow pipeline-sync.yml   (Auszug, 10.12.2026)
2026-12-10T16:42  workflow_dispatch  34bf1515  success   ← von Hand nachgezogen
2026-12-10T12:15  push               b1edefe1  success   ← letzter automatischer Sync
(Merges um 16:22 und 16:35 durch app/github-actions: kein Lauf)

Nightly 48210360984, 09.12.2026 02:06 UTC, Job prepare
Error: ci/full-suite (13b2468a) liegt hinter main (15cfae74) — Pipeline-Sync nicht erfolgt
    at resolvePipeline (scripts/ci-pipeline.mjs:58:39)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Workflow-Tests | `scripts/ci-pipeline.test.mjs` | prüft `syncPipeline` und `resolvePipeline`, nicht die Auslöser |

Die Lücke liegt nicht im Skript, sondern im Auslöser: Kein Test liest die `on:`-Blöcke. Ein Fix
zieht den Test nach (zum Beispiel: `pipeline-sync.yml` muss einen Auslöser haben, der auch nach
einem Bot-Merge greift).

## Eingrenzung

GitHub erzeugt für Ereignisse des eigenen `GITHUB_TOKEN` keine weiteren Workflow-Läufe
(Schutz vor Rekursion). `automerge.yml` und `dependabot-automerge.yml` stellen den Auto-Merge mit
diesem Token; der Merge läuft als `github-actions[bot]`. Darum feuern die auf `push` reagierenden
Workflows nicht: `pipeline-sync.yml`, ebenso `cache-warm.yml` und `site-deploy.yml` (Pfadfilter).
Betroffen sind beide Merge-Wege über Workflows. Ein Merge über ein Nutzerkonto ist nicht
betroffen.

## Fix

Entschieden von Jan am 10.12.2026: Weg A. `pipeline-sync.yml` hat zusätzlich einen Takt
(`3-59/10 * * * *`, alle zehn Minuten). Der Sync ist idempotent und zieht den Testbranch per
Fast-forward auf `main`; so sind auch die Dependabot-Merges abgedeckt. Der Test in
`scripts/ci-pipeline.test.mjs` prüft den Auslöser und war ohne den Takt rot. Den Vorschlag B
(Wächter zieht selbst nach) gibt es nicht, er deckte nur das Label `automerge`.

Nicht abgedeckt: `cache-warm` und `site-deploy` feuern nach Bot-Merges weiter nicht, und
`Fixes #n` schließt Issues nach Bot-Merges nicht selbst.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt: https://github.com/securesight-ai/AncientVoid/issues/1013
- [x] `bugfix` — Fix in PR, der Issue #1013 schließt
