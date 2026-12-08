---
id: BUG-0312
slug: e2e-suite-nightly-rot
status: done
severity: S2
area: e2e
instance: ci
commit: "25cab687"
forge: "https://github.com/securesight-ai/AncientVoid/issues/582"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Nightly-Läufe 45815476829 bis 46424777759 (Job-Tickets #450, #451, #452, #460, #466); Tracker-Sichtung 30.11.2026 (EPIC-P94)"
---

# BUG-0312 — Die E2E-Suite ist seit dem 26.11.2026 im Nightly rot: Specs hängen hinter der Oberfläche, Bausteine sind verschoben, Regressionen und Flakes

## Gesehen

Der Nightly (`nightly.yml` auf `ci/full-suite`) ist seit dem 26.11.2026 in jedem
Planlauf rot — 14 Läufe in Folge (23.11.–30.11.), letzter grüner Lauf 25.11.
23:28 UTC (`45721686012`, `dae00453`). Rot ist nur der E2E-Teil; `vitest-full`
und `k8` laufen grün. Lauf `46424777759` (30.11., `25cab687`): 45 fehlgeschlagene
Tests in 18 Spec-Dateien, dazu 4 flaky. Der lokale Volllauf auf `fb3e910a`
(Linux, 2 Worker, 56 min) bestätigt das Bild: 939 passed, 42 failed, 3 flaky,
16 skipped — 42 fehlgeschlagene Tests in 16 Spec-Dateien.

Seit dem letzten grünen Lauf sind 81 PRs gemergt (72 Commits auf
`apps/pwa/src`, 58 auf `e2e/specs`), keiner mit Spec-Lauf im PR: Der PR-Gate
`verify` fährt keine E2E. Die Specs hängen damit hinter der Oberfläche her, und
einzelne Änderungen haben dokumentierte Schwellen unterschritten.

## Erwartet

Zwei aufeinanderfolgende Nightly-Läufe enden komplett grün (AC-P94-1). Jede
Spec beschreibt die Oberfläche, die auf `main` ist; eine Spec, die einer
absichtlichen Änderung hinterherhängt, wandert mit dem auslösenden PR.

## Repro

1. CI: `gh run view 46424777759 --log-failed` — die Blöcke
   `N) [projekt] › e2e/specs/<spec>.spec.ts:Zeile › Titel` je Shard, oder die
   JUnit-Artefakte `e2e-report-shard-<n>` (`test-results/e2e-junit.xml`).
2. Lokal, ganzer Satz: `npx playwright test` auf `fb3e910a` (56 min) — 42 failed.
3. Lokal, gezielt: `npx playwright test e2e/specs/<spec>.spec.ts --workers=1`
   für eine der 16 unten genannten Dateien.

**Ergebnis nach Schritt 3:** je Spec mindestens ein roter Test mit den Fehlern
aus dem Abschnitt „Logs“.

**Häufigkeit:** immer (14 Planläufe in Folge; lokal reproduzierbar bis auf die
drei nur-in-CI-roten Dateien `layout`, `querformat`, `chat-aeltere-laden`)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-gehosteter Runner (Nightly, 1 Worker je Shard) und lokal (Linux, 2 Worker) |
| Commit | `25cab687` (Nightly 46424777759) · `fb3e910a` (lokaler Volllauf) |
| Node-Version | 24 (CI) · 26.13.1 (lokal) |
| Adapter | dummy und Stand-in-CLIs (`e2e/support/bin`) |
| Repro-Weg | E2E (Playwright Chromium gegen echten Hub) |

## Logs

Auszug je Klasse aus Lauf 46424777759 (`--log-failed`, gekürzt):

```text
breiten.spec.ts:80        Error: expect(received).toEqual(expected) // deep equality
                          + "412px Nyx: < 44px button.ui-button „Schließen“"
                          + "412px Session: < 44px button.ui-button.back-btn „Zur Übersicht“" (21 Ziele)
settings-layout.spec.ts   Error: expect(locator).toHaveText(expected) failed   (Desktop :20, Handy :40)
statistik.spec.ts:59      Error: expect(locator).toHaveCount(expected) failed   (vier Reiter)
notifications.spec.ts     Test timeout of 45000ms exceeded. (:97, :147, :263, :282 ×3)
                          Error: Panel unter der Glocke (Zoom 130 %)            (:371, :383)
steer.spec.ts:39          Error: locator.click: Error: strict mode violation:
                          getByRole('button', { name: 'Stop' }) resolved to …
chat-aeltere-laden.spec.ts:19
                          Error: {"seq":"51","fund":null,"min":1,"max":590,"zeilen":589}
layout.spec.ts:8          Error: expect(received).toBeGreaterThanOrEqual(expected)  (12,8 % statt ≥ 50 %)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `npm run test:e2e` im Nightly (4 Shards) | 45 fehlgeschlagene Tests in 18 Spec-Dateien, 4 flaky (Lauf 46424777759) |
| E2E lokal | `npx playwright test` auf `fb3e910a` | 42 fehlgeschlagene Tests in 16 Spec-Dateien, 3 flaky |
| PR-Gate | `.github/workflows/ci.yml`, Job `verify` | fährt keine E2E — die Lücke, durch die die Specs hinter die Oberfläche geraten (EPIC-P94 T94.8, ADR-0134) |

## Eingrenzung

Kein einzelner Defekt, sondern vier Fehlerklassen über 18 Spec-Dateien
(EPIC-P94 §3.1). Zuordnung der Dateien und der erste Befund:

| Klasse | Spec-Dateien | Befund |
|---|---|---|
| 1 Erwartungslisten | `settings-layout`, `navigation`, `statistik`, `funktionsinventar` | Specs zählen Titel, Reiter und Wege, die die Oberfläche nicht mehr so führt |
| 2 Verschobene Bausteine | `notifications`, `notifications-glow`, `shortcuts`, `tool-pane` | Panel-/Kopf-Locator, Esc-Fokus und Zoom-Position des Benachrichtigungs-Panels; verwandt mit BUG-0303/0304/0305 (Blatt-Stapelung) |
| 3 Regressionskandidaten | `breiten`, `zoom-flaechen`, `repo-galaxie`, `themes`, `layout`, `querformat`, `workspace-tiles` (nur lokal) | dokumentierte Schwellen (≥ 44 px Ziele, Lesehöhe, Token-Farben) — erst messen: echter Regress oder veraltete Spec-Annahme |
| 4 Flakes | `chat-aeltere-laden`, `harness`, `pause-queue`, `steer` | Zeitrennen und ein mehrfach auflösender `Stop`-Locator |

## Fix

Je Klasse ein PR (EPIC-P94 T94.1); die Nutzer-Meldungen zur Blatt-Stapelung
(BUG-0303, BUG-0304, BUG-0305) laufen in Klasse 2 mit. Dieser Abschnitt führt
nach jedem Merge, was der PR geändert hat.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (EPIC-P94 T94.1) — `done` am 07.12.2026: zwei aufeinanderfolgende
  komplett grüne Nightly-Läufe seit 01.12.2026: [`47579076339`](https://github.com/securesight-ai/AncientVoid/actions/runs/47579076339)
  (05.12.2026) und [`47657745519`](https://github.com/securesight-ai/AncientVoid/actions/runs/47657745519)
  (06.12.2026); die Job-Tickets #450, #451, #452, #460, #466 sind geschlossen
  (Auto-Close beim grünen Lauf `46766714057` am 01.12. bzw. als Dubletten mit
  Verweis auf diese Akte); BUG-0304 und BUG-0305 sind `done`. Die beiden roten
  Läufe danach (06./07.12.) betraf nur noch `vitest-full`, nicht den E2E-Teil.
