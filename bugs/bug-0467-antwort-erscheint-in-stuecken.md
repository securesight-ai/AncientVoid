---
id: BUG-0467
slug: antwort-erscheint-in-stuecken
status: done
severity: S2
area: pwa
instance: dev
commit: "9c815751b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1762"
epic: ""
created: 2026-12-25
reporter: "Nutzer, 25.12.2026 (Chat einer omp-Session)"
---

# BUG-0467 — Eine Antwort erscheint im Chat in Stücken: was eine Nachricht sein soll, steht als acht Zeilen da

## Gesehen

Im Chat einer omp-Session steht die Abschlussmeldung des Agenten als acht
Zeilen nebeneinander, jede mitten im Wort abgeschnitten („## La“ | „ungsstand“:** …“).
Im Überblick ist die Meldung so nicht als eine Nachricht zu lesen; ob alles
erledigt ist und was offen bleibt, ist daran nicht zu erkennen.

## Erwartet

Was der Agent als eine Nachricht schreibt, steht im Chat (Überblick und
Details) als **eine** Nachricht: ein Text, ein Aufklappen, ein Kopieren, eine
Vorlesetaste. Ein neuer Prompt, ein Werkzeugaufruf, ein Fehler oder eine
sichtbare Systemzeile beendet die Nachricht; Denken des Agenten ebenfalls.

## Repro

Prüfstand, laufender Hub, omp über den ACP-Adapter. Gelesen über die
Lese-Adresse des Vermittlers am selben Strom, den `hubctl tail` zeigt.

1. Einen Prompt senden, der eine längere Antwort auslöst (hier: „Wie ist die
   Lage …“ in Session `bfb17829…`, 25.12.2026 07:04 UTC).
2. Den Strom des Zugs lesen:
   `GET /api/sessions/<id>/events?afterSeq=44704&limit=2000`.
3. Die `assistant`-Ereignisse ab Seq 46605 ansehen.

**Ergebnis nach Schritt 3:** eine Meldung des Agenten, acht
`assistant`-Ereignisse (Seq 46605–46612, je 321–371 Zeichen, im Abstand von
je etwa 1,5 s). Die zweite Meldung desselben Zugs kommt in zwei Stücken
(Seq 46658–46659). Jedes Ereignis wird im Chat zu einer eigenen Zeile.

**Häufigkeit:** immer, wenn eine Antwort länger als etwa 1,5 s streamt oder
der Strom länger als 1,5 s stockt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Prüfstand, laufender Hub (Stand vom 24.12.2026) |
| Commit | Stand vor dem Rollout von P123/P124; die Stellen unten gelten auf `main` (`9c815751b`) unverändert |
| Node-Version | 26.13.1 |
| Adapter | omp (`@ancientvoid/adapter-acp`) |
| Repro-Weg | Tail des Hubs über die Lese-Adresse des Vermittlers; die PWA nicht am laufenden Hub gesehen (Token-Gate), dafür am Test-Hub mit dem ACP-Stand-in (Spec unten) |

## Logs

```text
Session bfb17829… (omp), 08:01:04–08:01:13 UTC — EINE Meldung, acht Ereignisse:
  46605 len=356 «Alles, was ich ohne dich erledigen kann, ist fertig und auf `main`. … ## La»
  46606 len=342 «ungsstand“:** T123.1 bis T123.7 und T123.9 sind umgesetzt, …»
  46607 len=321 «25 vor main“, richtig sind 0 vor und 36 hinter `main`. …»
  …
  46612 len=49  « Nächstes die Eingabe-Origin ein und baue T123.8.»
Session bfb17829…, 08:02:20–08:02:22 — die zweite Meldung in zwei Stücken (57 und 227 Zeichen)

Session 3d315177… (omp), dieselbe Regel:
  Seq 1525, 1526, [1527 system:acp.context], 1528 — drei Abschnitte einer Nachricht, dazwischen die Kontextmeldung
  Seq 864 → 869 → 878 — drei EIGENE Meldungen, dazwischen nur `thinking`
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Contract | `packages/contracts/test/sessions/assistant-message.test.ts` | nicht vorhanden |
| Unit (PWA) | `apps/pwa/test/features/session/chat-level.test.ts`, die sechs Fälle „BUG-0467“ | rot: fünf von sechs — zwei Zeilen statt einer, die Fundstelle mitten in der Nachricht ohne Platz |
| Unit (PWA) | `apps/pwa/test/features/session/second-opinion-at-message.test.ts` | nicht vorhanden |
| Unit (Hub) | `apps/hub/test/features/sessions/handover.test.ts` | rot: „Zuletzt gesagt“ zählt Abschnitte („- Tests laufen“ statt „- Tests laufen grün.“) |
| Unit (Hub) | `apps/hub/test/features/sessions/session-prompt.test.ts` (Fokusvorschlag) | rot: das Modell liest nur den letzten Abschnitt („Anfang der Antwort: Token-Erneuerung repariert.“) |
| Unit (Hub) | `apps/hub/test/features/sessions/review-draft.test.ts` (Zweitmeinung) | rot: die Auswahl am ersten oder letzten Abschnitt bringt nur diesen |
| Unit (Hub) | `apps/hub/test/features/swarm/last-assistant-parts.test.ts` | rot: `lastAssistant` liefert „\n```“ — den letzten Abschnitt des Plans |
| E2E | `e2e/specs/nachricht-aus-abschnitten.spec.ts` | nicht vorhanden |

## Eingrenzung

- **Quelle:** `packages/adapters/acp/src/turns.ts:179–182` leert den Textpuffer
  alle `LIVE_FLUSH_MS` (1500 ms, `config.ts:145`) als eigenes `assistant`-Ereignis
  in den Strom (BUG-0033, Live-Text auf dem Handy); `turns.ts:31–38` tut das
  Weitere 1,5 s nach dem letzten Update (BUG-0293). Das ist gewollt — ein
  Ereignis ist dort ein **Abschnitt**, keine Nachricht.
- **Leser:** jeder Leser nahm ein Ereignis als ganze Nachricht.
  `apps/pwa/src/features/session/domain/turns.ts:355–362` machte je Abschnitt
  eine Chat-Zeile. Im Hub: `session-titles.ts:33` (Fokusvorschlag),
  `handover.ts:125` (letzte drei Antworten der Übergabe),
  `swarm-session-port.ts:36` (letzte Antwort für den Koordinator),
  `second-opinion-draft.ts:135–137` (die gewählte Antwort).
- **Grenze, kein Kleber:** zwischen zwei Abschnitten einer Nachricht liegt
  nichts oder `system:acp.context`. `thinking` dazwischen heißt neue Meldung
  (Seq 864 → 869), ebenso Werkzeug, Fehler, sichtbare Systemzeilen und das
  Zugende.

## Behebung

Die Regel steht im Vertrag, `assistantMessages`
([`packages/contracts/src/sessions/assistant-message.ts`](../packages/contracts/src/sessions/assistant-message.ts)),
und Hub und PWA lesen sie gleich: Aufeinanderfolgende `assistant`-Abschnitte,
zwischen denen nichts oder nur `acp.context` liegt, sind **eine** Nachricht —
`seq` und Zeit des ersten, `text` aller, `endSeq` der letzte. Alles andere
beendet die Nachricht. Gleiche Ereignisobjekte ergeben gleiche
Nachrichtobjekte, damit die Zeilen der PWA nur neu zeichnen, wenn sich ihr
Inhalt ändert (T18.6).

- **PWA:** `chatItemsOf` baut den Chat (Überblick und Details) aus den
  Nachrichten; „Alles“ zeigt weiter jedes Ereignis. Eine Fundstelle — auch die
  auf einen späteren Abschnitt — führt zum Anfang der Nachricht und hält ihre
  Zeile offen. Nach dem Strom (BUG-0208) ist nur der Anfang einer Nachricht ein
  Sprungziel: Ihre späteren Abschnitte wachsen in dieselbe Zeile. Die Karte
  einer Zweitmeinung bleibt an der Nachricht, an deren Abschnitt sie gewählt
  wurde.
- **Hub:** Fokusvorschlag, Übergabe, `lastAssistant` des Schwarm-Ports und die
  Zweitmeinung lesen Nachrichten; die Zweitmeinung führt jeder Abschnitt der
  gewählten Nachricht zu ihr.

**Grenzen.** Ein ausgelagerter Abschnitt (über 4 KB, K5) bleibt eigene Zeile,
bis sein Text geladen ist — geladen wird nur in der Zeile selbst. Zwei
Meldungen, zwischen denen im Strom nichts steht (zwei Züge eines Harness ohne
Werkzeug dazwischen), erscheinen als eine Nachricht mit zwei Absätzen: Es gibt
kein Merkmal, das sie trennt.

Am Test-Hub mit dem ACP-Stand-in (zehn Zeichen, 5 s Stille, der Rest): im
Überblick eine Zeile, die mit dem ersten Abschnitt beginnt zu wachsen, als
Vorschau steht der ganze Text zum Aufklappen; in den Details dieselbe Zeile;
„Alles“ zeigt beide Ereignisse; ein Link auf den letzten Abschnitt öffnet die
ganze Nachricht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
