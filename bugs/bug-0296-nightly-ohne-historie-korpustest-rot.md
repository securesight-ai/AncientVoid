---
id: BUG-0296
slug: nightly-ohne-historie-korpustest-rot
status: done
severity: S2
area: ci
instance: ci
commit: "7d7ac16a"
forge: "https://github.com/securesight-ai/AncientVoid/issues/465"
epic: "P84 T84.1b"
created: 2026-11-29
reporter: "Agent-Session (EPIC-P84-Stand prüfen, 29.11.2026)"
---

# BUG-0296 — Nightly ohne Git-Historie: P84-Korpustest fällt in `vitest-full`

## Gesehen

Der Nightly-Job `vitest-full` ist seit dem Lauf vom 27.11.2026, 11:51 UTC rot.
Der einzige fehlgeschlagene Test der ganzen Suite (Stand 29.11.:
3669 bestanden, 1 fehlgeschlagen) ist
`scripts/eval/corpus.test.mjs › P84 frozen corpus › names every identifier a
hidden check needs that the start revision does not have` (T84.1b, PR #461).

## Erwartet

Der Job ist grün wie vor PR #461. Der Test liest absichtlich Commits aus der
Geschichte des Repos; der Checkout des Jobs muss sie mitbringen.

## Repro

Voraussetzung: Repo-Kopie der Tiefe 1 — so checkt `nightly.yml` den Job aus
(`actions/checkout` ohne `fetch-depth`). `ci.yml` (`verify`) und lokale Klone
holen die volle Historie, deshalb ist der Test dort grün.

1. `git clone --depth 1 <repo> && npm ci`.
2. `npx vitest run scripts/eval/corpus.test.mjs`.

**Ergebnis nach Schritt 2:** `1 failed | 4 passed (5)`.

```text
Error: Command failed: git show 6daa2c1eb6ba3762dbe3d94df5db001d51636d14:apps/pwa/test/app/route.test.ts
fatal: path 'apps/pwa/test/app/route.test.ts' exists on disk, but not in '6daa2c1eb6ba3762dbe3d94df5db001d51636d14'
 ❯ git scripts/eval/solvability.mjs:45:28
 ❯ unnamed scripts/eval/solvability.mjs:46:33
 ❯ scripts/eval/corpus.test.mjs:25:26
```

3. `git fetch --unshallow` (entspricht `fetch-depth: 0`), Schritt 2 wiederholen.

**Ergebnis nach Schritt 3:** `5 passed (5)`.

**Häufigkeit:** immer — fünf Nightly-Läufe am Stück (27.11. 11:51 bis
29.11. 11:38 UTC), lokal in der Flach-Kopie bei jedem Aufruf.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions, `nightly` / Job `vitest-full` (gehosteter Runner) |
| Commit | `7d7ac16a` (Stand des letzten roten Laufs); seit `603ecf6d` rot |
| Node-Version | 24 |
| Adapter | keiner (Script-Test) |
| Repro-Weg | `npx vitest run scripts/eval/corpus.test.mjs` in einer Flach-Kopie |

## Logs

[Nightly 46258229559](https://github.com/securesight-ai/AncientVoid/actions/runs/46258229559),
[Job vitest-full](https://github.com/securesight-ai/AncientVoid/actions/runs/46258229559/job/141331744284)
(gekürzt, gleicher Wortlaut wie der Auszug oben):

```text
 FAIL  scripts/eval/corpus.test.mjs > P84 frozen corpus > names every identifier a hidden check needs that the start revision does not have
Error: Command failed: git show 6daa2c1eb6ba3762dbe3d94df5db001d51636d14:apps/pwa/test/app/route.test.ts
fatal: path 'apps/pwa/test/app/route.test.ts' exists on disk, but not in '6daa2c1eb6ba3762dbe3d94df5db001d51636d14'
 Test Files  1 failed | 471 passed | 1 skipped (473)
      Tests  1 failed | 3669 passed | 37 skipped (3707)
```

Vorherige Läufe mit demselben Test: 46081518349, 46139916945, 46194660968.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Scripts | `scripts/ci-pipeline.test.mjs` „gives vitest-full the full history: the P84 corpus test reads historical commits (BUG-0296)“ | **rot** (`expected undefined to be +0`) |
| Nightly | Job `vitest-full` (`.github/workflows/nightly.yml`) | **rot** seit dem 27.11.2026 |

## Eingrenzung

`.github/workflows/nightly.yml`, Checkout des Jobs `vitest-full`: kein
`fetch-depth`, also Tiefe 1. Der Test ruft `unnamed()`
(`scripts/eval/corpus.test.mjs:25`), das per `git show <Referenz>:<Testdatei>`,
`git diff <Start> <Referenz>` und `git grep … <Start>` Commits aus der
Geschichte liest (`scripts/eval/solvability.mjs:46-52`). In einer flachen Kopie
löst Git die 40-Zeichen-OID zunächst ohne Objektprüfung auf und meldet erst
beim Pfad den irreführenden „exists on disk, but not in“ — nicht etwa, dass
der Commit fehlt. Der Korpus selbst ist in Ordnung: 19 von 19 Aufgaben fallen
ohne Historie, 0 von 19 mit.

## Fix und Verifikation

Fix: `fetch-depth: 0` für den Checkout des Jobs `vitest-full`, mit Kommentar
warum — wie in `ci.yml`. Die Jobs `k8`, `e2e-shards` und `e2e` lesen keine
Historie und bleiben bei Tiefe 1.

Regressionstest in `scripts/ci-pipeline.test.mjs`: ohne den Fix rot
(`expected undefined to be +0`), mit Fix grün; `scripts/ci-pipeline.test.mjs`
und `scripts/eval/corpus.test.mjs` zusammen 31 bestanden.

Beleg aus der CI: Der erste Nightly-Lauf nach dem Merge,
[Nightly 46296527437](https://github.com/securesight-ai/AncientVoid/actions/runs/46296527437)
vom 29.11.2026 auf `4423d5f7`, zeigt
[Job `vitest-full`](https://github.com/securesight-ai/AncientVoid/actions/runs/46296527437/job/141451752879)
**success** (18:40:24–18:45:13 UTC); die Läufe davor waren an genau diesem Job
gescheitert. `#465` ist mit PR #497 geschlossen. Die E2E-Shards desselben
Laufs sind ein anderer Fehler (`e2e/specs/breiten.spec.ts:80`, nicht P84).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue vorhanden: [#465](https://github.com/securesight-ai/AncientVoid/issues/465) (automatisch angelegter CI-Bug, `nightly-bugs.yml`) — kein zweites anlegen
- [x] `bugfix` — Fix gemergt (PR #497, `4423d5f7`), Nightly-Beleg vom 29.11.2026
