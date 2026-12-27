---
id: BUG-0476
slug: evo-pool-strom-ohne-schluss
status: done
severity: S2
area: scripts
instance: dev
commit: "2ed608a34"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1783"
epic: ""
created: 2026-12-26
reporter: "Nutzerrückmeldung vom 26.12.2026 („lokale Modelle arbeiten nicht sauber, eine Session wieder abgebrochen“), Hub-Events, Journal des Modellpools und Kernel-Journal des Modellrechners"
---

# BUG-0476 — Der Evo-Pool leitet eine abgebrochene Antwort als ganze weiter und lässt das ausgefallene Modell im Pool

## Gesehen

Eine Session am lokalen Modell `av-evo/qwen4-35b` (Adapter pi) endet nach dem ersten
Prompt im Fehler. Im Chat stehen vier Systemmeldungen: zweimal „Fehler beim Provider —
Stream ended without finish_reason“, dann „Modell auf dem Evo nicht verfügbar — Qwen4
35B A3B ist ausgefallen: model is unavailable; inspect /v1/status“, dann „Fehler beim
Provider — ohne Text“. Die Session steht auf `error`.

## Erwartet

Der Pool merkt, dass die Antwort des Modells ohne Schluss endet, räumt das Modell ab
und liefert die Anfrage einmal neu — der Mensch bekommt seine Antwort. Geht das nicht,
steht ein Satz mit der Ursache da, und der nächste Prompt trifft ein frisch geladenes
Modell.

## Repro

Der Auslöser ist ein Grafikprozessor-Reset; der lässt sich nicht bestellen. Beobachtet
am 26.12.2026, 19:15 Uhr, an Session `e231bacb…`:

1. Session mit pi und `av-evo/qwen4-35b` öffnen, einen Prompt senden.
2. Warten.

**Ergebnis nach Schritt 2:** Nach 60 s `ring gfx_0.0.0 timeout`, `GPU reset begin`,
10 s später `GPU reset succeeded`. loom-serve endet mit
`driver_failure: status=DATA_LOSS(15) message="gpu.event_wait"`. Die vier Meldungen
oben, Zug mit `reason:"error"` beendet.

Der Defekt am Code ist mit dem Stellvertreter von loom-serve reproduziert
(`scripts/evo/server.test.mjs`, drei Tests zu „bricht … ab“): Ohne Fix kommt die
Antwort ohne Schluss beim Client an (200, leer oder abgeschnitten), das Modell bleibt
im Pool.

**Häufigkeit:** immer, wenn das Modell mitten in der Antwort ausfällt; am 26.12.2026
einmal in 14 Tagen.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Hub auf dem Arbeitsrechner, Modellpool auf dem Evo |
| Commit | `b8767b958` |
| Node-Version | 26 |
| Adapter | pi 1.10.0 |
| Repro-Weg | Hub-Events der Session, Journal des Modellpools, Kernel-Journal |

## Logs

Journal des Modellpools, UTC:

```text
18:11:30 evo start qwen4-35b pid 507977
18:11:34 evo ready qwen4-35b 4337 ms, belegt 48.1 GiB
18:16:04 evo loom qwen4-35b IREE HAL device event: type=driver_failure severity=error
18:16:04 evo loom qwen4-35b   driver_failure: status=DATA_LOSS(15) message="gpu.event_wait"
18:16:06 evo stop qwen4-35b
```

Kernel, Ortszeit:

```text
19:16:02 amdgpu: ring gfx_0.0.0 timeout, signaled seq=281988, emitted seq=281990
19:16:04 amdgpu: Failed to suspend process pid 507977
19:16:04 amdgpu: GPU reset begin!. Source:  1
19:16:14 amdgpu: GPU reset(93) succeeded!
```

Hub-Events der Session, UTC:

```text
18:16:04 provider.error category=unknown raw="Stream ended without finish_reason"
18:16:04 provider.error category=unknown raw="Stream ended without finish_reason"
18:16:12 provider.error category=server   raw="507: {\"message\":\"Evo: Qwen4 35B A3B ist ausgefallen: model is unavailable; inspect /v1/status\"}"
18:16:12 provider.error category=unknown raw=""
18:16:13 session.turn_end reason="error"
```

Der Stopp um 18:16:06 kommt erst durch den zweiten Versuch von pi: Erst dann sagt
loom-serve `loom_route_error`, erst dann wirft der Pool das Modell raus.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/evo/server.test.mjs` | rot ohne Fix (Antwort ohne Schluss kommt als ganze weiter, kein Neuladen) |

## Eingrenzung

`scripts/evo/server.mjs`: `pipeline(upstream.body, res)` gibt den Strom unverändert
weiter. Ein Strom mit Status 200, der ohne `finish_reason` endet, ist kein Fehler
(kein Status ≥ 500, keine gescheiterte Registrierung) — das Modell bleibt im Pool und
sagt für die nächste Anfrage nur noch „unavailable“.

## Behebung

Der Pool liest jede Antwort mit Status 200 mit und prüft auf den Schluss
(`finish_reason` mit Wert, im Strom danach `[DONE]`). Fehlt er oder bricht die
Verbindung ab: Das Modell fliegt raus (`evo abort` und `evo stop` im Journal). Kam noch
kein Stück beim Menschen an, lädt der Pool das Modell neu und stellt dieselbe Anfrage
noch einmal — nach einem Treiberfehler mit 15 s Wartezeit, so lange brauchte der Reset
am 26.12.2026 (nur am Journal gelesen, nicht am Gerät ausgelöst). Scheitert auch das,
antwortet der Pool mit 507 und einem Satz. Was schon weitergeleitet wurde, wird nie
wiederholt. Geht der Mensch, bleibt das Modell im Pool.

**Nachbesserung nach dem Review auf #1784:**

- Der Pool liest die Ursache erst, nachdem das Modell gestoppt ist. loom-serve sagt sie
  mit seinem Ende; vorher konnte im Journal und im 507-Satz „loom-serve meldete: nichts“
  stehen, obwohl ein Treiberfehler der Grund war.
- `data: [DONE]` zählt nur am Zeilenanfang als Schluss. Stand die Zeichenfolge im Text des
  Modells, galt die Antwort als beendet — und das Modell blieb nach einem Abbruch im Pool,
  der Zustand dieser Akte.
- Eine Wirkung, die der erste Commit-Text nicht nannte: Das eigene Zeitlimit von 900 s
  wirft das Modell jetzt ebenfalls raus und beendet die Antwort geordnet mit dem, was kam;
  ohne ein Stück wiederholt der Pool. Vorher zerstörte es die Antwort (Verbindungsabbruch
  beim Client) und das Modell blieb. Ein Modell, das 15 Minuten nichts liefert, gehört
  raus — gewollt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
