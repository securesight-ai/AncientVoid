---
id: BUG-0393
slug: nightly-prepare-hinterherziehendes-main
status: done
severity: S2
area: ci
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1311"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0393 — Nightly `prepare` scheitert, wenn main während des Wartens nachzieht

## Gesehen

`resolvePipeline` liest den main-Head einmal vor der Schleife. Zieht main
während der Wartezeit nach (Merge), folgt `ci/full-suite` auf den neuen Stand —
`sha === head` bleibt für immer falsch, `prepare` wirft nach 90 s „liegt hinter
main — Pipeline-Sync nicht erfolgt“, obwohl der Testbranch korrekt synchronisiert
ist.

## Erwartet

`prepare` liefert den Testbranch-SHA, sobald er dem jeweils aktuellen main-Head
gleicht.

## Repro

Wegwerf-Test gegen `scripts/ci-pipeline.mjs` mit einer Fake-API (kein Netz):

1. Fake-API aufsetzen: Poll 1 liefert für `ci/full-suite` den alten Stand, danach main → B; Poll 2 liefert für `ci/full-suite` → B.
2. `sleep` sofort auflösen lassen, `waitMs` auf 60 ms setzen.
3. `resolvePipeline` aufrufen und beobachten.

**Ergebnis nach Schritt 3:** 28 921 API-Aufrufe in 60 ms, dann Wurf (siehe Logs)
— im Fake-Poll nie `sha === head`, weil `head` vom Anfang stehen bleibt.

**Häufigkeit:** immer, sobald main während der Wartezeit nachzieht

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Fake-API, Wegwerf-Test zu `scripts/ci-pipeline.mjs`) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Skriptlauf mit Fake-API |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
threw: ci/full-suite (bbbb2222) liegt hinter main (aaaa1111) — Pipeline-Sync nicht erfolgt
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `node --test scripts/ci-pipeline.test.mjs` | grün; kein Fall „main zieht während des Wartens nach“ |

Ohne Fix rot müsste: `scripts/ci-pipeline.test.mjs` — „resolve folgt einem main,
das während des Wartens nachzieht“.

## Eingrenzung

`scripts/ci-pipeline.mjs:54` (`const head = …` vor der Schleife); in der Schleife
(`:56-59`) wird nur `pipelineSha` neu gelesen.

**Einordnung:** Der beobachtete rote Lauf #1270 (Lauf 49686061501, 16.12. 00:43
UTC, Step `node scripts/ci-pipeline.mjs resolve`) hat dieselbe Fehlerstelle; ob
dort Sync-Verzug oder dieser Defekt wirkte, ist ohne Job-Log nicht zu
entscheiden (Vermittler verweigert die Log-Weiterleitung). Verwandt und nicht
identisch: BUG-0185-Nachlauf, BUG-0372.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` — siehe „Fix (16.12.2026)“

## Fix (16.12.2026)

**Ursache:** `scripts/ci-pipeline.mjs:54` — `resolvePipeline` las den main-HEAD einmal
vor der Schleife; in der Schleife wurde nur `ci/full-suite` neu gelesen. Zog main
während der Wartezeit nach, konnte `sha === head` nie mehr zutreffen.

**Änderung:** Der main-HEAD wird in jedem Durchlauf vor dem Testbranch gelesen
(`scripts/ci-pipeline.mjs:53-62`); Frist, Schrittintervall und Fehlertext bleiben, der
Text nennt jetzt den am Ende aktuellen main-HEAD. Zwei bestehende Tests an die
Aufrufreihenfolge (main, Testbranch je Durchlauf) angepasst.

**Test:** `scripts/ci-pipeline.test.mjs` — „resolve folgt einem main, das während des
Wartens nachzieht (BUG-0393)“: ohne Fix rot (die Schleife läuft weiter, bis die Fake-API
aufgebraucht ist: `TypeError: Cannot read properties of undefined`), mit Fix grün.
Negativkontrolle „resolve scheitert auch bei nachziehendem main, wenn der Testbranch
wirklich hinterläuft“: wirft nach Fristablauf mit dem neuen HEAD.

**Gates:** `npx vitest run scripts/ci-pipeline.test.mjs` 46/46 grün; `npm run lint`,
`npm run typecheck` grün. Breitere Läufe laut Auftrag nicht gefahren.

**Grenze:** Ob der rote Lauf 49686061501 (#1270) an diesem Defekt oder an Sync-Verzug
lag, ist ohne Job-Log nicht entscheidbar (Vermittler verweigert die Log-Weiterleitung).

PR: https://github.com/securesight-ai/AncientVoid/pull/1326
