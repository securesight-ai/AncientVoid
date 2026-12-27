---
id: P0007
title: PR-Pipeline wartet auf E2E: die Shards im PR-Gate bestimmen Laufzeit und Runner-Minuten
status: solved
area: ci
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: [0169]
skills: []
superseded_by:
---

# P0007: PR-Pipeline wartet auf E2E: die Shards im PR-Gate bestimmen Laufzeit und Runner-Minuten

**Suspected cause:** Jeder PR mit Oberflächen-, Hub-, E2E- oder Contract-Änderung fährt alle 1330 E2E-Tests in 4 Shards mit je 1 Worker.

## Attempts

- V1 2026-12-27
  - **Context:** GitHub Actions, `ci.yml`; Baseline aus den letzten 80 gewerteten `ci`-Läufen
  - **Change:** `e2e-scope` (und damit `e2e-pr-shards`, `e2e-pr`) läuft nur noch für `release/**`, nicht mehr für PRs nach `main`/`integration/**`; E2E bleibt im Nightly
  - **Why:** Nutzerentscheid 27.12.2026
  - **Hypothesis:** Die E2E-Shards bestimmen die Wartezeit eines PRs
  - **Expected (before the test):** PR-Lauf nach `main` höchstens 10 min (vorher Median 36,2 min, p95 54,6 min, n=31); alle drei E2E-Jobs SKIPPED, PR trotzdem mergebar
  - **Result:** PR #1853: Öffnung → Merge 2 min 27 s, die drei E2E-Jobs SKIPPED, Wächter hat gemergt. Der PR hätte aber auch den alten Pfad-Filter nicht ausgelöst; der Beleg für einen Oberflächen-PR steht noch aus
  - **Decision:** adopted (ADR-0169)
  - **Evidence:** https://github.com/securesight-ai/AncientVoid/pull/1853
- V2 2026-12-27
  - **Context:** PR #1867 ändert `e2e/**`; der alte Pfad-Filter hätte dafür die E2E-Shards gestartet
  - **Change:** nichts, Nachprüfung zu V1
  - **Why:** Beleg für einen PR, der früher E2E ausgelöst hätte
  - **Hypothesis:** wie V1
  - **Expected (before the test):** die drei E2E-Jobs SKIPPED, Öffnung → Merge höchstens 10 min
  - **Result:** alle drei SKIPPED, Öffnung → Merge 2 min 47 s
  - **Decision:** adopted
  - **Evidence:** https://github.com/securesight-ai/AncientVoid/pull/1867
