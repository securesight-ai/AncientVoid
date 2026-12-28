---
id: BUG-0492
slug: acp-denken-in-stuecken
status: done
severity: S3
area: adapters
instance: dev
commit: "3e56653a2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1902"
epic: ""
created: 2026-12-28
reporter: "Nutzer, 28.12.2026 (Verlauf einer ACP-Session)"
---

# BUG-0492 — Ein Gedanke steht im Verlauf einer ACP-Session als viele Einträge, mitten im Satz getrennt

## Gesehen

In „Verlauf“ steht ein zusammenhängender Gedanke des Modells als bis zu 20 `thinking`-Zeilen
untereinander, im Abstand von je etwa 1,5 s und mitten im Satz getrennt.

## Erwartet

Wie bei pi: Der Gedanke läuft live mit und steht danach als **ein** Eintrag im Verlauf.

## Repro

Hub mit einem Agenten über `@ancientvoid/adapter-acp`, dessen Modell länger als 1,5 s am Stück denkt.

1. Einen Prompt senden, der längeres Denken auslöst.
2. Im Chat auf „Verlauf“ stellen.

**Ergebnis nach Schritt 2:** ein Gedanke, viele `thinking`-Ereignisse.

**Häufigkeit:** immer, wenn ein Gedanke länger als etwa 1,5 s streamt oder der Strom so lange stockt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | gesehen auf einem Stand vom 27.12.2026, Quelle auf `main` (`3e56653a2`) unverändert |
| Adapter | FreeHand 0.1.4 über `@ancientvoid/adapter-acp`, lokales Modell mit rund 30 Token/s |
| Repro-Weg | PWA, gezählt in der `events.jsonl` der Session |

## Logs

```text
Eine Session, erste sieben Minuten: 17 Denkphasen → 108 thinking-Ereignisse
Stücke je Phase: 2 3 2 4 3 4 20 15 2 5 5 17 2 5 7 5 7
Eigenes Protokoll des Agenten im selben Zeitraum: 16 Gedanken, jeder an einem Stück
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Adapter | `packages/adapters/acp/test/adapter-cancel.test.ts`, „BUG-0492: ein Gedanke läuft live mit …“ | rot: keine Live-Frames |
| Adapter | ebenda, „BUG-0492: ohne Live-Kanal …“ | grün, hält den bisherigen Weg fest |
| E2E | `e2e/specs/nachricht-aus-abschnitten.spec.ts`, „BUG-0492“ | rot: zwei `thinking`-Ereignisse, während der Gedanke noch läuft |

## Eingrenzung

`packages/adapters/acp/src/turns.ts:180–182` leert den Puffer des Mappers alle `LIVE_FLUSH_MS` (1500 ms)
als eigenes Ereignis in den Strom, `turns.ts:31–38` noch einmal nach 1,5 s Stille. Das war der Weg, den Text
live zu zeigen (BUG-0033), bevor es Live-Frames gab (ADR-0083). Der ACP-Adapter hat sie nie gespeist.
BUG-0471 setzt die Abschnitte einer **Antwort** beim Lesen wieder zusammen, das Denken nicht.

## Behebung

Der Mapper speist die Denk-Deltas in die `LivePump` des Vertrags. Solange ein Gedanke live läuft, lässt der
Takt ihn liegen (`flushInterim`); er wird ein Ereignis, sobald Text, ein Werkzeug, ein Plan oder das Zugende folgt.
Ohne `ctx.stream` bleibt es bei Abschnitten, sonst sähe man bis zum Ende nichts.

**Grenzen.** Antworttext kommt weiter in Abschnitten und wird nach BUG-0471 beim Lesen zusammengesetzt. Bricht
der Hub mitten im Gedanken ab oder wird die Session gestoppt, fehlt im Verlauf der bis dahin gedachte Teil, wie
bei pi. Bisher fehlten höchstens 1,5 s. Schon gespeicherte Stücke bleiben, wie sie sind.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
