---
id: BUG-0341
slug: dark-lauf-reparatur-sieht-den-fehler-nicht
status: done
severity: S2
area: loops
instance: ci
commit: "f9bb6639"
forge: "https://github.com/securesight-ai/AncientVoid/issues/681"
epic: EPIC-P91
created: 2026-12-02
reporter: Nutzer + Agent (Review PR #674)
---

# BUG-0341 — Reparatur-Agent eines Dark-Laufs bekommt den Fehler nicht: 1 MB Log-Ende statt Guard-Name

## Gesehen

Dark-Lauf auf EPIC-P96 (PR #674): `verify` rot in beiden Reparaturrunden
(`275d7e90`, `f9bb6639`). REPAIR-4 fixte einen vitest-Fehler aus dem Log-Ende
(`16258d9b ^ B pwa: Fabric Guide-Inventar und CSS-Tokens für CI-verify`), am
eigentlichen Fehler — `check:knip`, zwei ungenutzte Exporte — arbeitete die
Runde vorbei. Der Lauf hielt mit rotem Pflicht-Check; alle Aufgaben waren
trotzdem abgehakt.

## Erwartet

Der Reparatur-Agent sieht den roten Guard mit Grund in wenigen Zeilen — so,
wie ihn ein Mensch an der CI sieht —, nicht 9.000 Zeilen bestandener Tests.

## Repro

`gh run view 46818798539 --job 143247032106 --log` (Job `verify` am
`f9bb6639`, Stand vor dem Fix) auswerten:

| Messung | Wert |
|---|---|
| Protokoll des Steps gesamt | 9.284 Zeilen, 1.734.454 Bytes |
| `check:knip`-Meldung („Unused exported types") | Zeile 299, ~55 KB |
| `ciLog()`-Fenster (`log.slice(-LOG_CHARS)`, `LOG_CHARS = 1_000_000`) | letzte 1 MB = ab ~Zeile 5.300 |
| Treffer „knip" im Fenster | **0** |
| Annotation des Check-Runs | genau eine: „Process completed with exit code 1." |

**Ergebnis:** Das Fenster enthält ausschließlich `test:fast`-Ausgabe (550
Dateien grün) — der Fehler liegt außerhalb. Die Check-Run-Annotation nennt
keinen Guard.

**Häufigkeit:** immer, solange ein Guard vor dem Test-Block rot ist (alle
14 Guards des Compound-Steps laufen *vor* `cat test-results/fast-tests.log`).

## Ursache

- `.github/workflows/ci.yml`: `npm run -s "$gate" || fehler=1` setzt keine
  `::error::`-Zeile; `cat test-results/fast-tests.log` hängt das ganze
  Testprotokoll ans Schrittende.
- `packages/loops/ralph-hub/src/dark.ts` `ciLog()`: `gh run view --log-failed`
  und `slice(-1_000_000)` — das Ende des Compound-Steps.

## Logs

```
verify  2026-12-02T05:41:12.2125698Z Unused exported types (2)        ← Zeile 299
verify  2026-12-02T05:45:12.0408754Z  Test Files  550 passed | 1 skipped   ← Zeile 9231
verify  2026-12-02T05:45:12.0422596Z ##[error]Process completed with exit code 1.
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `ralph-hub.dark-autonomy.test.ts` „CI rot mit Guard-Annotation → der Grund nennt den Guard" | neu; vorher Grund „CI rot: verify" ohne Guard, `run view` statt `api` |
| Unit | `annotationsToText` (reine Funktion) | neu |

## Abschluss

Fix gemergt über PR #682 (Commit `cf0f7827`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).
