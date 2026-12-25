---
id: BUG-0474
slug: nachricht-verschwindet-in-der-arbeit
status: done
severity: S2
area: pwa
instance: dev
commit: "a1db605bf"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1772"
epic: ""
created: 2026-12-25
reporter: "Nachtest zu BUG-0471 am echten Strom, 25.12.2026"
---

# BUG-0474 — Eine Nachricht, der noch ein Schritt folgt, verschwindet in der gefalteten Arbeit

## Gesehen

Im letzten Zug der Session `bfb17829…` („Wie ist die Lage …“) standen zwei
Meldungen des Agenten an den Menschen: die Abschlussmeldung (2533 Zeichen in
acht Abschnitten) und der Hinweis auf die offene Entscheidung (284 Zeichen).
Auf beide folgten im selben Zug noch Werkzeugaufrufe. Der Chat zeigte vom Zug
nur den Auftrag und eine Zeile Arbeit — in Überblick und Details keine Meldung.
Ob alles erledigt ist und was offen bleibt, war nicht abzulesen.

## Erwartet

Eine Nachricht an den Menschen bleibt stehen, auch wenn im selben Zug noch
Schritte folgen (die Erinnerung eines Harness, eine Rückfrage, ein weiterer
Aufruf). Nur eine Einleitung („Jetzt die Tests:“) gehört zur Arbeit.

## Repro

1. Echter Strom der Session `bfb17829…`, Zug Seq 45967–46679, durch
   `chatItemsOf(zug, true, stufe)` mit dem Stand vor der Korrektur.
2. Test-Hub, ACP-Stand-in, Prompt „Bitte PLAN MELDUNG“: ein Schritt, eine
   Meldung, ein Schritt, eine kurze Antwort; Session öffnen, Überblick.

**Ergebnis:** zu 1 `["user", "work"]` bei zehn `assistant`-Ereignissen im Zug.
Zu 2 eine Zeile (die kurze Antwort); die Meldung steckt als Notiz in der Arbeit.

**Häufigkeit:** immer, wenn auf eine Meldung im selben Zug ein Werkzeugaufruf
folgt — bei omp der Regelfall, wenn der Harness nachfasst oder eine Rückfrage
folgt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Prüfstand (echter Strom, gelesen über die Lese-Adresse des Vermittlers); Test-Hub der E2E |
| Commit | `a1db605bf` (Stand von `main` vor der Korrektur; die Stelle gilt seit EPIC-P43) |
| Node-Version | 26.13.1 |
| Adapter | omp (`@ancientvoid/adapter-acp`), ACP-Stand-in |
| Repro-Weg | Strom mit der Chat-Regel gelesen; PWA (Playwright) |

## Logs

```text
chatItemsOf(Zug 45967–46679, live, "overview"), vor der Korrektur  → ["user", "work"]
                                             nach der Korrektur  → ["user", "work",
                                                                  "assistant(seq 46605–46612, 2533 Zeichen)",
                                                                  "assistant(seq 46658–46659, 284 Zeichen)"]
E2E „BUG-0474: eine Nachricht, der noch ein Schritt folgt …“, ohne die Korrektur:
  expect(rows).toHaveCount(2)   Expected: 2   Received: 1
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (PWA) | `apps/pwa/test/features/turns.test.ts`, die zwei Fälle „BUG-0474“ | rot: `["user", "work"]` statt `["user", "work", "assistant"]` |
| Unit (PWA) | `apps/pwa/test/features/session/chat-level.test.ts`, „BUG-0474“ | rot: Überblick und Details ohne die Nachricht |
| E2E | `e2e/specs/nachricht-aus-abschnitten.spec.ts`, „BUG-0474: …“ (Schlüssel `MELDUNG` des ACP-Stand-ins) | rot: 1 Zeile statt 2 |

## Eingrenzung

`apps/pwa/src/features/session/domain/turns.ts`: `flushAsNotes` machte jeden
Agententext zur Notiz der Arbeit, sobald ein weiterer Schritt kam
(`if (hasStep) flushAsNotes(work)`). Das ist die Regel von EPIC-P43 T43.4
(„Text zwischen Schritten gehört zur Arbeit und faltet mit ihr“). Sie ging von
kurzen Einleitungen aus („Ich lese zuerst die README.“). omp schreibt zwischen
den Schritten Befunde und Stand: In 2000 Ereignissen der Session `3d315177…`
77 Meldungen zwischen Schritten von 23 bis 1261 Zeichen.

## Behebung

Eine Einleitung ist ein Absatz von höchstens 100 Zeichen und gehört zur Arbeit
(in den Details als Notiz an ihrer Zeit). Alles andere zwischen zwei Schritten
ist eine Nachricht und steht offen — nach der Zeile der Arbeit, vor der
Antwort; in Überblick und Details, auch während der Zug noch läuft. Die Grenze
ist am Strom von `3d315177…` gemessen: Einleitungen bis 98 Zeichen, Meldungen
ab 104.

**Grenze:** Eine Meldung unter 100 Zeichen in einem Absatz bleibt Notiz der
Arbeit — in den Details beim Aufklappen der Arbeit, im Überblick nicht.

Am echten Strom der Session `bfb17829…` stehen jetzt beide Meldungen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
