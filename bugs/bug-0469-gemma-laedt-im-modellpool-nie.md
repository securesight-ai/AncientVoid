---
id: BUG-0469
slug: gemma-laedt-im-modellpool-nie
status: done
severity: S2
area: scripts
instance: dev
commit: "d61447cf3"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1768"
epic: ""
created: 2026-12-25
reporter: "Sonde mit loom-serve auf dem Evo, 25.12.2026, nach Journal des Modellpools"
---

# BUG-0469 — Gemma 4 12B lädt im Modellpool nie

## Gesehen

Gemma 4 12B (`av-evo/gemma-4-12b`) wird im Pool gestartet und nach 120 s wieder
gestoppt. Eine Anfrage hat es nie beantwortet — am 24.12.2026 zweimal, am 25.12.2026 in
der Sonde bei jedem Versuch.

## Erwartet

Gemma lädt und antwortet; im Katalog stehen 24 GiB.

## Repro

1. `av-evo/gemma-4-12b` wählen und warten.

**Ergebnis:** zwei Minuten Warten, dann „Start fehlgeschlagen“. Unabhängig von Halogen.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Hub auf dem Arbeitsrechner, Evo über den Vermittler |
| Commit | `52604020a` |
| Node-Version | 22 (Pool auf dem Evo) |
| Adapter | pi 1.10.0 |
| Repro-Weg | Journal des Pools, Sonde mit `loom-serve --pool_backing=fixed` |

## Logs

`loom-serve` beim Start mit festem Pool, 25.12.2026:

```text
driver_failure: status=RESOURCE_EXHAUSTED(8) message="… AMD allocation request: byte_length=63448207616 …"
```

59 GiB in einem Stück: Der feste Pool legt den Zustand für den vollen Kontext der
Modellkarte an (160 768 Token, vier Sitze). Mit 7 GiB Gewichten sind das 66 GiB — mehr
als der Planwert und mehr als neben jedem anderen Modell passt. Elastisch lädt dasselbe
Modell und antwortet nach 4,7 s mit 7,4 GiB.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/evo/catalog.test.mjs` | prüfte die Startargumente nicht; rot ohne Fix |

## Eingrenzung

`scripts/evo/catalog.mjs` (`args: ["--pool_backing=fixed"]` bei Gemma).

## Behebung

Gemma startet elastisch. Die 24 GiB des Katalogs reichen für die Gewichte und vier Sitze
à 32 000 Token.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
