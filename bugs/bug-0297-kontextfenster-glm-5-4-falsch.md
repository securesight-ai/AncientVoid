---
id: BUG-0297
slug: kontextfenster-glm-5-4-falsch
status: open
severity: S3
area: models
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/504"
epic: ""
created: 2026-11-29
reporter: Nutzer (Session 8378ccaa, Übergabe 29.11.2026)
---

# BUG-0297 — Kontextanzeige nennt für `zai/glm-5.4` ein 204.800er Fenster — pi läuft mit 1 M

## Gesehen

Statuszeile einer Pi-Sitzung mit `zai/glm-5.4` am 29.11.2026, 18:23 UTC:

```text
108,959 Tokens erzeugt · 21.3 M Tokens verarbeitet · Context 135 % · free 0 of 204,800
```

Der Hub behauptet ein 204.800-Token-Fenster, der Provider nahm dieselbe Sitzung
bis 399.096 Eingabe-Tokens an (Seq 1168, 18:48 UTC → „Kontext 195 %“), und pi
verdichtete kein einziges Mal (0 `pi.compaction_*` / `pi.auto_compaction_*`
in der ganzen Sitzung). Für den Nutzer liest sich das als „Compaction
funktioniert nicht“ — dabei ist die **Anzeige** falsch.

## Erwartet

Die Anzeige nennt das Fenster, mit dem pi tatsächlich arbeitet: 1.000.000
Tokens für `glm-5.4` — dann steht dort „Kontext 40 %“, und fehlendes
Verdichten bei 400k ist korrekt (pi verdichtet ab `contextWindow − 16384`).

## Repro

Voraussetzung: Hub mit Pi-Adapter (`envFiles: ZAI_API_KEY`), pi 1.7.0, Modell
`zai/glm-5.4`.

1. Sitzung mit pi starten, Modell `zai/glm-5.4` wählen.
2. So lange arbeiten lassen, bis ein Aufruf > 204.800 Eingabe-Tokens meldet
   (Sitzung 8378ccaa: Seq 306, 10:24 UTC, `input=208270`).
3. Statuszeile der Sitzung lesen.

**Ergebnis nach Schritt 3:** `Context 135 % · free 0 of 204,800` (Seq 740) —
rot, über 100 %, obwohl jeder Aufruf erfolgreich war.

**Häufigkeit:** immer

## Ursache (belegt, nicht vermutet)

`packages/models/src/index.ts:22` — die kuratierte Tabelle (ADR-0032) kennt
`glm-5.4` nicht; die Regel `["glm-5", 204_800]` (gemeint für das Basismodell
`glm-5`) fängt jede unbekannte 5.x-Version per Teilstring ein. pi meldet in
seiner Modell-Ansage (`pi.model`) genau diesen Wert:

```json
{"seq":3,"ts":"2026-11-29T10:13:12.391Z","type":"system","summary":"pi: Modell zai/glm-5.4","payload":{"kind":"pi.model","model":"zai/glm-5.4","contextWindowTokens":204800}}
```

Drei Quellen sagen unabhängig 1.000.000:

| Quelle | Fenster `glm-5.4` |
|---|---|
| pi 1.7.0, eigener Katalog (`pi --list-models`, über den Adapter mit dem Schlüssel aus der Config) | `zai/glm-5.4 · 1M Kontext` |
| models.dev, `zai-coding-plan/glm-5.4` (die erklärte Quelle der Tabelle, Stand 29.11.2026) | `context: 1000000` |
| die Sitzung selbst: 399.096 Eingabe-Tokens ohne Overflow-Fehler | ≥ 399.096 |

pi verdichtet nach `docs/compaction.md` bei `contextTokens > contextWindow −
reserveTokens` — also bei ~983.600, nicht bei 204.800. Dass der Mechanismus
selbst funktioniert, belegt Sitzung 43be3238 (gpubox, 131.072er Fenster): dort
standen am selben Tag elf erfolgreiche `pi.compaction_end` mit Grund
`threshold`.

Nebbefund: dieselbe Tabelle speist den ACP-Adapter (`acp.model` für
`zai-coding-plan/glm-5.4` → 204800).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `b14dd378` (main, 29.11.2026) |
| Node-Version | 26.13.1 |
| Adapter | pi 1.7.0, JSON-Modus (oneshot) |
| Repro-Weg | EventStore (`data/sessions/<id>/events.jsonl`, K7) + PWA-Statuszeile |

## Logs

Auszug `events.jsonl` der Sitzung 8378ccaa (nur `pi.usage`, aufsummiert):

```text
seq   ts (UTC)   input    out   Σ erzeugt   Σ verarbeitet
10    10:13:16     8244   231         231          8.475
306   10:24:24   208270   443      69.194      8.073.425   ← Fenster laut Hub überschritten, Aufruf erfolgreich
740   18:23:15   276204   409     108.959     21.253.379   ← die gemeldete Zeile (135 %)
1168  18:48:25   399096   791     201.071     57.499.916   ← 195 %, weiterhin ohne Verdichten
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/models/test/models.test.ts` — `contextWindowFor("zai/glm-5.4")` | nicht vorhanden (Regel `glm-5` ungetestet) |
| Unit | `packages/adapters/pi/test/adapter.test.ts` — Fenster aus `pi --list-models` | nicht vorhanden |

`contextWindowFor("zai/glm-5.4")` muss 1.000.000 liefern (heute 204.800), und
der Adapter muss das Fenster nehmen, das pi selbst nennt, wenn die Tabelle
abweicht — sonst wiederholt sich der Fehler mit dem nächsten Modell, das die
Tabelle nicht kennt.

## Eingrenzung

- `packages/models/src/index.ts:22` — Regel `["glm-5", 204_800]` fängt `glm-5.4` ein.
- `packages/adapters/pi/src/index.ts:347` — `contextWindowFor(model)` als einzige
  Quelle, obwohl `pi --list-models` die Spalte `context` liefert (der Adapter
  liest sie schon fürs Label, wirft die Zahl aber weg).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
