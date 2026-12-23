---
id: BUG-0441
slug: wanduhr-tests-im-parallelen-satz
status: open
severity: S3
area: tests
instance: dev
commit: "28fe62c2d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1690"
epic: "EPIC-P114"
created: 2026-12-23
reporter: "Agent, 23.12.2026 (lokales Gate zum Abschluss von EPIC-P114)"
---

# BUG-0441 — Wanduhr-abhängige Tests reißen im parallelen Satz unter Last

## Gesehen

`npm run gate` ist auf einem 16-Kern-Schreibtisch mit laufenden anderen
Sessions zweimal an zeitkritischen Tests rot, bevor der dritte Lauf grün
wurde. Jeder Fehler war ein Zeitbudget, keiner eine fachliche Aussage.

| Lauf | Last (1 min) | Arbeiter | Ergebnis |
|---|---|---|---|
| 1, 22.12., 23:00 | 26 bis 36 | 14 | rot, 5 von 6650: vier Zeitlimits 15 s, eins 90 s |
| 2, 22.12., 23:10 | 9 bis 24 | 14 | rot, 2 von 6650: Schranke 9 statt höchstens 8, Zeitlimit 90 s |
| 3, 22.12., 23:20 bis 23.12., 01:00 | 5 bis 13 | 4 (`VITEST_WORKERS=4`) | grün; E2E 3 von 1261 erst im Wiederholungsversuch |

Betroffene Fälle:

- `scripts/check-architektur.test.mjs`: „Skript startet und --status druckt
  Tabelle“ (Zeitlimit 15 s, Lauf 1)
- `scripts/check-core-migration.test.mjs`: „über jede Quelldatei des
  Arbeitsbaums“ (15 s, Lauf 1)
- `scripts/release/artifact.test.mjs`: „contracts-Tarball“ (15 s, Lauf 1)
- `apps/hub/test/features/fabric/qualification-e2e.test.ts`: „Pflichtmatrix“
  (15 s, Lauf 1)
- `apps/hub/test/modules/voice/stt-routes.test.ts`: „einundsechzig Sekunden
  Diktat behalten ihre Live-Woerter“ (90 s, Lauf 1 und 2; auch allein unter
  Last 25)
- `apps/companion/test/companion.test.ts`: „focus moves after the preview“
  (Lauf 2)
- E2E, Fehlversuch im Lauf 3: `e2e/specs/stt-modus.spec.ts:194`,
  `e2e/specs/browser-workspace.spec.ts:33` (Desktop),
  `e2e/specs/second-opinion.spec.ts:30` (Desktop)

## Erwartet

Wanduhr- und Port-Dateien stehen in `scripts/slow-tests.json` und laufen
seriell als Tier B (Kommentar in `vitest.config.ts`). `npm test` und `gate`
sind auf einem belegten Schreibtisch grün.

## Repro

gesehen (Kommandozeile): drei Läufe `npm run gate` auf `28fe62c2d`, jeweils
an anderer Last. Isolation: die fünf Dateien aus Lauf 1 allein gestartet;
vier bestanden, `stt-routes.test.ts` lief weiter ins Zeitlimit.

## Umgebung

Node 26.13.1, Linux, 16 Kerne. Grundlast 8 bis 10 durch andere Programme,
Spitzen durch eine fremde Session mit Browser-Screenshot-Lauf. Commit
`28fe62c2d`.

## Logs

```text
TestTimeoutError: Test timed out in 15000ms.   (check-architektur.test.mjs:701)
TestTimeoutError: Test timed out in 90000ms.   (stt-routes.test.ts:228)
AssertionError: expected 9 to be less than or equal to 8
                                                (companion.test.ts:155)
Error: expect(locator).toHaveAttribute(expected) failed
                                                (stt-modus.spec.ts:206)
  3 flaky · 53 skipped · 1205 passed (1.7h)   (E2E, Lauf 3)
```

## Tests

Lücke: `scripts/slow-tests.json` (neun Einträge) enthält weder
`stt-routes.test.ts` noch `companion.test.ts`. Beide prüfen Wanduhr: ein
Diktat von 61 Sekunden mit 90 Sekunden Budget und eine Schranke aus
„Watch-Intervall ÷ Tastverzögerung“. `scripts/gen-slow-tests.test.mjs` prüft
den Generator der Liste, nicht ob wanduhrabhängige Dateien darauf stehen.

## Eingrenzung

CI ist grün (`verify` auf PR #1682; `nightly` am 22.12. um 12:03 auf
`0d7e8f69b4`). BUG-0218 behandelt zeitkritische Schwankungen unter
parallelem Tier A, gebunden an Windows und BUG-0170; hier ist es Linux mit
Hintergrundlast. Workaround: `VITEST_WORKERS=4`.

## Handoff

Skill `bugfix`. Je Datei entscheiden: Slow-Liste, Budget oder Härtung des
Rennens. In dieser Akte steht kein Fix.
