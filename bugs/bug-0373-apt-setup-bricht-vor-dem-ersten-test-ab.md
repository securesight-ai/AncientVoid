---
id: BUG-0373
slug: apt-setup-bricht-vor-dem-ersten-test-ab
status: done
severity: S2
area: ci
instance: ci
commit: "1074daa5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1018"
epic: ""
created: 2026-12-10
reporter: "Agent (Übergabe EPIC-P106, 10.12.2026)"
---

# BUG-0373 — APT-Setup der CI-Jobs bricht mit Exitcode 100 ab, bevor ein Test läuft

## Gesehen

Der Schritt „System-Werkzeuge“ (`sudo apt-get update -qq && sudo apt-get install -y -qq $APT_TOOLS`)
endete am 10.12.2026 zweimal mit „E: Unable to locate package …“ und Exitcode 100: im PR-Lauf
48570624490 (#1009, `e2e-pr-shards (4)`, 14:40 UTC) und im Nightly 48619815470 (erster Versuch,
`e2e-shards (4)`, 18:45 UTC). Beide Male lief kein Test. Der Nightly blieb so lange rot, bis der
Job einmal neu gestartet wurde; der zweite Versuch war komplett grün.

## Erwartet

Ein vergänglicher APT-Fehler am Runneranfang kostet höchstens einen Neuversuch im selben Schritt.
Ein dauerhafter Fehler lässt den Job laut rot.

## Repro

Nicht gezielt auslösbar, es ist eine Vergänglichkeit auf dem Runner. Feststellen lässt es sich so:

1. `gh run view <id> --log-failed` eines roten Laufs öffnen.
2. Im Schritt „System-Werkzeuge“ stehen „Unable to locate package“ und „exit code 100“.

**Häufigkeit:** zweimal am 10.12.2026, beide Male Shard 4.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions, gehosteter Runner |
| Commit | `1074daa5` |
| Node-Version | 24 |
| Adapter | — |
| Repro-Weg | Lauf-Log |

## Logs

```text
Lauf 48570624490, e2e-pr-shards (4), 14:40:28 UTC gestartet
E: Unable to locate package ffmpeg
E: Unable to locate package poppler-utils
E: Unable to locate package tesseract-ocr
##[error]Process completed with exit code 100.

Lauf 48619815470 (Versuch 1), e2e-shards (4), 18:45:02 UTC gestartet
E: Unable to locate package ffmpeg … ripgrep
##[error]Process completed with exit code 100.
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Workflow-Tests | `scripts/ci-pipeline.test.mjs` | prüfte die Werkzeug-Schritte nicht; nach Anlage rot für `nightly` |

## Eingrenzung

Vermutlich endet `apt-get update -qq` auch bei fehlgeschlagenen Index-Downloads mit 0 und
unterdrückt die Meldung; `apt-get install` findet die Pakete danach nicht. Das ist ein Problem
des Runners, kein Fehler im Repo. Belegt ist nur die Fehlermeldung, nicht dieser Ablauf.

## Fix

`ci.yml` hatte seit #1009 im Schritt „System-Werkzeuge“ einen einmaligen Neuversuch. `nightly.yml`
zieht in allen drei Jobs nach: `vitest-full`, `k8`, `e2e-shards`. Der Test in
`scripts/ci-pipeline.test.mjs` verlangt den Neuversuch für beide Workflows.

Die Wirkung ist nur an einer Attrappe belegt (erst rot, dann grün ergibt 0; dauerhaft rot ergibt
100). An einem echten APT-Ausfall hat der Neuversuch noch nicht gegriffen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt: https://github.com/securesight-ai/AncientVoid/issues/1018
- [x] `bugfix` — Fix in PR, der Issue #1018 schließt
