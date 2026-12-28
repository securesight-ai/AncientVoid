---
id: BUG-0441
slug: wanduhr-tests-im-parallelen-satz
status: in-progress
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

Skill `bugfix`. Je Datei entscheiden: Slow-Liste, Budget oder Härtung des Rennens.

## Behebung (28.12.2026, Teil)

Je Datei entschieden. Gemessen ohne Last und unter künstlicher Last (24 bis 28 CPU-Schleifen auf
16 Kernen, Last 28 bis 46):

| Datei und Fall | Vorher | Jetzt | Ohne Last | Unter Last |
|---|---|---|---|---|
| `scripts/check-architektur.test.mjs` — „Skript startet und --status druckt Tabelle“ | startete das Skript über den ganzen Arbeitsbaum | startet es an einem kleinen Baum auf der Platte (`--root`); die übrigen Fälle messen mit leerem N10, sonst startet jeder Aufruf `check-di` über den ganzen Baum | 446 ms | 0,8–1,2 s |
| `scripts/check-core-migration.test.mjs` — „über jede Quelldatei des Arbeitsbaums“ | ein Fall für den ganzen Baum, 15 s | ein Fall je Bereich, Frist 60 s — ein Wächter gegen Hängen, keine Leistungszusage | längster 3,1 s | längster 17–19 s |
| `scripts/release/artifact.test.mjs` — „funktioniert auch mit relativem Zielpfad“ | 15 s für einen Bau von contracts | 60 s, wie der Fall darüber | 3,6–4,2 s | 10–19 s |
| `apps/hub/test/features/fabric/qualification-e2e.test.ts` — „Pflichtmatrix“ | zwei Fälle, jeder mit eigenem Lauf (Git, Bau, Tests), je 15 s | ein Lauf in `beforeAll` mit 60 s, beide Fälle lesen ihn | 6,5 s je Datei | grün |
| `apps/companion/test/companion.test.ts` — „focus moves after the preview …“ | zwei Schranken aus der Wanduhr: getippt ≤ 16 + 8, Schätzung ± 8 | „nach dem letzten Fokusbericht folgt keine Taste“ (ohne Uhr); die Schätzung des Companion ist nie kleiner als das Getippte und nie länger als der Text | — | grün |

Beleg unter Last: die fünf Dateien zusammen, dreimal grün (133 Fälle, 41–64 s bei Last 35 bis 46).
Die Frist von 60 s für den Bau in `artifact.test.mjs` ist belegt: mit 15 s riss der Fall bei
19 s Laufzeit.

`qualification-e2e.test.ts` ist eine eingefrorene Testdatei des core-Umzugs (Regel 6 von
`check:core-migration`: unverändert außer Importen). Die Änderung steht deshalb mit Grund in
`testChanges` von `.core-migration.json` — wie es `docs/core-umzug-schnittplaene.md` verlangt:
ein Lauf in `beforeAll` mit 60 s statt zweier Läufe mit je 15 s.

**Nicht angegangen:**

- `apps/hub/test/modules/voice/stt-routes.test.ts` — „einundsechzig Sekunden Diktat behalten ihre
  Live-Woerter“: unter Last nicht zu wiederholen. Allein und zusammen mit den vier anderen
  Dateien, bei Last 28 bis 46: 0,6–1,0 s, grün. Der Fall bleibt unverändert im schnellen Satz —
  die Slow-Liste nimmt nach ihrem eigenen Test nur Dateien über 10 s (`gen-slow-tests.test.mjs`),
  die Datei dauert 2,7 s. Tritt das Zeitlimit wieder auf, ist die Stelle weiterhin unbekannt.
- Die drei wackeligen E2E-Fälle aus Lauf 3 (`stt-modus.spec.ts`, `browser-workspace.spec.ts`,
  `second-opinion.spec.ts`).

## Nachtrag 28.12.2026: zwei Stellen gehärtet

- `e2e/specs/stt-modus.spec.ts`: Der Langdruck hielt fest 1900 ms bei 1500 ms Schwelle. Stockt die Seite länger als
  die Differenz, kommt das Loslassen vor dem Menü. Die Spec hält jetzt, bis das Menü steht. Mit künstlich auf 2100 ms
  verspäteter Schwelle: vorher 5 von 6 rot (darunter `toHaveAttribute` wie im Befund), nachher 6 von 6 grün. Ob das die
  Ursache von Lauf 3 war, ist nicht belegt — dessen Trace gibt es nicht mehr.
- `apps/hub/test/modules/voice/stt-routes.test.ts`: Die Bremsschleife hatte keine Frist. Bleibt das Weiterreichen
  stehen, scheitert der Fall jetzt nach 20 s mit den Byte-Zahlen statt stumm nach 90 s (mit angehaltenem Zähler
  nachgestellt). Die Ursache des Stillstands unter Last ist weiter offen.

Offen: `browser-workspace.spec.ts:33` und `second-opinion.spec.ts:30`; zu beiden gibt es kein Fehlerbild.

`recovery-deadline.test.ts` (rot in der CI von #1946): Der Fall nahm die erste Zeile „recovery finished“; unter Last
schreibt sie auch eine andere Session. Er sucht jetzt nach der `sessionId` (mit verzögerten Nachbarn nachgestellt).
Im CI-Lauf davor waren außerdem `notifications.test.ts` („records errors“) und `steer-lease.test.ts` (`managed` statt
`observed`) rot, lokal grün; beide sind noch nicht untersucht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` — fünf von sieben Fällen behandelt, die Akte bleibt offen
