---
id: BUG-0468
slug: evo-meldet-bereit-bevor-das-modell-geantwortet-hat
status: done
severity: S2
area: scripts
instance: dev
commit: "b3f220076"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1766"
epic: ""
created: 2026-12-25
reporter: "Nutzerrückmeldung vom 25.12.2026, Hub-Events der Session und Journal des Modellpools"
---

# BUG-0468 — Evo meldet „Bereit“, bevor das Modell geantwortet hat

## Gesehen

Zwei Mängel beim Hochfahren eines Evo-Modells:

1. Der Pool meldet „Bereit“, sobald `/v1/models` das Modell nennt — also mit geladenen
   Gewichten. Erst die erste echte Anfrage legt bei festem Pool den Zustand an
   (Qwen4 35B: 16,5 GiB). Scheitert das, steht „Bereit“ und der erste Prompt failt.
2. Scheitert die Registrierung, sieht der Pool es nicht: Er fragt nur `/v1/models`.
   Gemma 4 12B wartete 120 s und endete mit „Start fehlgeschlagen …“.

## Erwartet

„Bereit“ heißt: Das Modell hat eine Anfrage beantwortet. Eine gescheiterte Registrierung
wird sofort mit ihrer Ursache gemeldet.

## Repro

Voraussetzung wie BUG-0467.

1. `av-evo/gemma-4-12b` wählen und „Bereit“ abwarten (Stand vor dem Fix: fester Pool).
2. Ersten Prompt senden.

**Ergebnis nach Schritt 1:** zwei Minuten „Warte auf Evo …“, dann Fehler.
**Ergebnis mit Qwen4 (25.12.2026):** „Bereit“ nach 21 s, Fehler erst beim Prompt.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner, Evo über den Vermittler |
| Commit | `52604020a` |
| Node-Version | 22 (Pool auf dem Evo) |
| Adapter | pi 1.10.0 |
| Repro-Weg | Hub-Events der Session, Journal des Pools, Sonde mit `loom-serve` |

## Logs

Journal `ancientvoid-models` auf dem Evo, 24.12.2026:

```text
23:58:06 evo start gemma-4-12b pid 1075466
23:58:06 evo loom gemma-4-12b {"event":"ready","address":"127.0.0.1:18341","models":1}
00:00:07 evo stop gemma-4-12b
```

Dazwischen 121 s nichts. `loom-serve` hatte die Registrierung nach 2 s als `failed`
geführt (`/v1/status`).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/evo/server.test.mjs` | kein Test zu Probelauf oder `/v1/status`; rot ohne Fix |

## Eingrenzung

`scripts/evo/server.mjs` (`acquire`: Bereitschaft über `/v1/models`, keine Anfrage).

## Behebung

Der Pool liest `/v1/status`: `ready` und `failed` mit der Ursache aus dem Log. Nach
`ready` schickt er eine Anfrage mit einer Ausgabe an das Modell; erst deren Antwort
heißt „Bereit“. Der Warm-Strom nennt die Phase („Lädt das Modell“, „Probelauf“).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
