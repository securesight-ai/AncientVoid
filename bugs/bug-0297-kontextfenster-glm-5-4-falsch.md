---
id: BUG-0297
slug: kontextfenster-glm-5-4-falsch
status: done
severity: S3
area: models
instance: dev
commit: "35904393"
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

## Fix

PR [#506](https://github.com/securesight-ai/AncientVoid/pull/506), drei Commits:

1. `23357a1b` — Tabelle: `glm-5.4 → 1.000.000`, vor der `glm-5`-Regel (wirkt auch für ACP).
2. `794f7838` — `parseModelTable` liefert die Kontext-Spalte als Zahl
   (`ListedModel.contextWindowTokens`); `reconcileContextWindow` gleicht sie
   mit der Tabelle ab (innerhalb der Druck-Rundung bleibt der genaue
   Tabellenwert, bei spürbarer Abweichung gewinnt pi).
3. `35904393` — pi-Adapter: liest einmal je Adapter `pi --list-models`
   (5-s-Deckel, dann Cache) und löst das Fenster in der Reihenfolge
   `contextWindows` → `contextWindowTokens` → pi → Tabelle auf. Schlägt das
   Listing aus, gilt die Tabelle, und das steht als `warn` im Adapter-Log.

## Bewiesen

- rot auf `b14dd378`, grün nach Fix:
  `npx vitest run packages/models/test/models.test.ts packages/adapters/pi/test/adapter.test.ts`
  (vorher 9 failed, u. a. `expected 204800 to be 1000000`; nachher 40 passed);
  `npx playwright test e2e/specs/harness.spec.ts -g "pi ohne konfiguriertes Fenster"`
  (vorher „Kontext 1.110 Tokens“, nachher „frei 129.990 von 131.100“).
- `packages/models` + `packages/adapters/pi`: 92 passed; `harness.spec.ts`:
  35 passed (mobile + desktop); Lint, Typecheck, `check:arch`,
  `check:adapter-matrix`, `check:context` grün.
- Live am echten pi 1.7.0 mit der Hub-Config (Listing read-only):
  `pi.model` → `{"model":"zai/glm-5.4","contextWindowTokens":1000000}`.

**Grenze:** Bestehende Sitzungen tragen ihr altes `pi.model`-Ereignis im Log
(K7). Die Ansage wird mit dem nächsten Start der Sitzung neu geschrieben —
rein ansehen ohne neuen Zug zeigt dort weiter 204.800.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix in PR #506, Issue schließt mit dem Merge
