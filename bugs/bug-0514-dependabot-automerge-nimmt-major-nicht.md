---
id: BUG-0514
slug: dependabot-automerge-nimmt-major-nicht
status: fixed
severity: S2
area: ci
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/2000"
epic: ""
created: 2026-12-29
reporter: "Merge der offenen PRs am 29.12.2026: Auto-Merge stand auf zwei Major-Bumps"
---

# BUG-0514 — Dependabot-Auto-Merge greift auch bei Major-Bumps

## Gesehen

`dependabot-automerge.yml` hat auf den Dependabot-PRs #1985 (`@fontsource/jetbrains-mono`
5.3.1 → 6.0.0) und #1986 (`typescript` 6.0.3 → 7.1.2, Exaktpin) Auto-Merge gestellt. Beide sind
Major-Bumps.

## Erwartet

Major-Bumps bleiben Handarbeit, kein Auto-Merge (`docs/ci-runbook.md`, Kopfkommentar des
Workflows: „gesperrte Versionen (z. B. `typescript` als Exaktpin) sollen nicht still kippen“).

## Repro

1. Lauf 52408156095 (PR #1986): `gh run view --job <Id> --log`. Der Schritt
   `dependabot/fetch-metadata` meldet `outputs.update-type: version-update:semver-major`.
2. Derselbe Lauf: ausgeführt ist „Auto-Merge für Patch/Minor stellen“, nicht „Major-Bump bleibt
   Handarbeit“ (Lauf 52408132547 zu #1985 genauso).
3. `gh pr view 1986 --json autoMergeRequest` → `mergeMethod: MERGE` (am 29.12.2026 abgestellt,
   ebenso an #1985).

**Ergebnis nach Schritt 2:** der falsche Schritt läuft.

**Häufigkeit:** immer — die Vergleichszeichenkette kommt von `fetch-metadata` nie.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions, Workflow `dependabot-automerge` |
| Commit | `c016fcb2d` |
| Repro-Weg | `gh run view`, `gh pr view` |

## Eingrenzung

`.github/workflows/dependabot-automerge.yml:24` und `:32` vergleichen mit `version-update:major`.
`dependabot/fetch-metadata` liefert `version-update:semver-major`, `…-semver-minor`,
`…-semver-patch` oder `version-update:other`. Die Bedingung `!= 'version-update:major'` ist damit
immer wahr, die Gegenbedingung immer falsch. Ge merged sind die beiden nur nicht, weil `verify`
rot war: an #1985 BUG-0512, an #1986 die Peer-Bereichsverletzung von `typescript-eslint`
(`typescript` `>=4.8.4 <6.1.0`). Bei grünem `verify` wäre der TypeScript-Major ohne Review auf
main gelandet.

## Tests (Lücke, kein Patch in dieser Akte)

Vorschlag: fail-closed — Auto-Merge nur bei `version-update:semver-patch` oder
`version-update:semver-minor`; alles andere, auch eine leere Ausgabe, bleibt Handarbeit.
`.github/**` braucht die Kreuzfreigabe der anderen Seite; in diesem Lauf nichts geändert.

Behelf bis dahin: `gh pr merge <Nummer> --disable-auto` an jedem Major-Bump.

## Korrektur 31.12.2026

Nur semver-patch und semver-minor lösen das Stellen des Auto-Merge aus.
Der allgemeine Wächter überspringt Dependabot anhand des PR-Autors bei beiden Ereignissen.
Regressionstest in scripts/ci-pipeline.test.mjs (BUG-0514).
