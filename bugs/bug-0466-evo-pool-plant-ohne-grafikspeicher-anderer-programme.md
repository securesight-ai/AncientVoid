---
id: BUG-0466
slug: evo-pool-plant-ohne-grafikspeicher-anderer-programme
status: done
severity: S2
area: scripts
instance: dev
commit: "565186105"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1765"
epic: ""
created: 2026-12-25
reporter: "Nutzerrückmeldung vom 25.12.2026, Hub-Events der Session und Journal des Modellpools"
---

# BUG-0466 — Der Evo-Pool plant ohne den Grafikspeicher, den andere Programme halten

## Gesehen

Qwen4 35B auf dem Evo meldet nach rund 20 s „Bereit“. Der erste Prompt scheitert mit
`503 {"message":"model is unavailable; inspect /v1/status","type":"loom_route_error"}`.
Neben dem Modellpool läuft Halogen.

## Erwartet

Der Pool lehnt das Modell vor dem Start ab und sagt, wie viel Grafikspeicher ihm fehlt,
wer den Rest hält und welche Modelle jetzt passen.

## Repro

Voraussetzung: Hub mit Evo-Brücke, Pool-Dienst auf dem Evo, dort läuft Halogen
(`flash_serve`). Der Modellkatalog führt Qwen4 35B mit 46 GiB Planwert.

1. Pi-Session öffnen, im Formular „Modell“ `av-evo/qwen4-35b` wählen.
2. „Bereit“ abwarten, „Test“ senden.

**Ergebnis nach Schritt 1:** Fortschrittsbalken, dann „Bereit“.
**Ergebnis nach Schritt 2:** keine Antwort, Fehlermeldungen des Providers.

**Häufigkeit:** immer, solange Halogen läuft

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner, Evo über den Vermittler |
| Commit | `52604020a` |
| Node-Version | 22 (Pool auf dem Evo) |
| Adapter | pi 1.10.0 |
| Repro-Weg | Hub-Events der Session (`GET /api/sessions/<id>/events`), Journal des Pools, Sonde mit `loom-serve` |

## Logs

Journal `ancientvoid-models` auf dem Evo, 25.12.2026:

```text
09:45:08 evo start qwen4-35b pid 1892920
09:45:30 evo ready qwen4-35b 21421 ms
09:45:54 evo loom qwen4-35b   driver_failure: status=RESOURCE_EXHAUSTED(8) message="… [memory_create]
          libamdf ERRNO status 0x0000000C; AMD allocation request: byte_length=17716740096 …"
09:45:56 evo stop qwen4-35b
```

Abfrage an `/dev/kfd` am selben Tag, gleicher Zustand: **30,05 GiB** frei. Qwen4 belegt
29,3 GiB Gewichte und fordert zur ersten Anfrage 16,5 GiB Zustand.

`/proc/meminfo` nannte dabei 87 GiB verfügbar: Halogen hält seine Reservation im Kernel,
nur ein Fünftel davon ist resident. Deshalb sagt `MemAvailable` nichts über den Platz
für den Pool.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/evo/server.test.mjs`, `scripts/evo/pool.test.mjs` | Planung kannte nur `MemAvailable`; rot ohne Fix |

## Eingrenzung

`scripts/evo/pool.mjs` (`plan`: Budget aus Arbeitsspeicher und eigenen Planwerten),
`scripts/evo/server.mjs` (`acquire`: keine Abfrage des freien Grafikspeichers).

## Behebung

Der Pool fragt vor jedem Start, was der Kernel an Grafikspeicher noch vergibt
(`/dev/kfd`, `scripts/evo/kfd.mjs`), und plant mit dieser Zahl. Reicht es nicht, weicht
zuerst ein eigenes, unbenutztes Modell; sonst lehnt der Pool ohne Start ab: 507 mit
„Zu wenig Grafikspeicher für …: braucht ca. … GiB, frei sind … GiB“, dem bekannten
Konkurrenten (Halogen) und den Modellen, die jetzt passen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
