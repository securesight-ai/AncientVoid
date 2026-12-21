---
id: BUG-0436
slug: modell-dienst-fehler-unklar
status: done
severity: S3
area: hub
instance: dev
commit: "879462840"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1588"
epic: ""
created: 2026-12-21
reporter: "Nutzerreport 21.12.2026 (Evo anderweitig in Nutzung), belegt vom Agenten"
---

# BUG-0436 — Modell-Dienst belegt oder weg: die Meldungen sagen nicht, was los ist

## Gesehen

Ist der lokale Modell-Dienst (Evo) belegt oder nicht erreichbar, zeigt die
Oberfläche Kurzworte statt eines Satzes:

- Inferenz-Tab, Karte „Frage an das Modell": hinter dem Modellnamen steht
  `· HTTP 502`; die Frage endet mit
  `Inferenz nicht erreichbar (Modell HTTP 502)` — obwohl der Dienst
  erreichbar ist und nur belegt war.
- Medien-Analyse: der Schritt scheitert mit `Bildmodell 503`, `Modell 502`
  oder `fetch failed`; dasselbe steht als Auftragsfehler.
- Inferenz-Quellen: `fetch failed` als Zustand.
- Das Journal schreibt währenddessen alle 2 s eine Warnung
  (`inference: evox2-halogen — fetch failed`) — 18 in 25 s.

Wer das liest, weiß nicht, welcher Dienst betroffen ist, ob er belegt oder
weg ist, und dass die Funktion damit gerade nicht nutzbar ist.

## Erwartet

Ein Satz, der den Dienst und seinen Zustand nennt — nicht erreichbar, belegt
(HTTP 5xx) oder lehnt ab (HTTP 4xx) — und sagt, dass die Funktion damit
gerade nicht möglich ist (Fail loud, Regel 6). Im Journal eine Warnung je
Zustandswechsel statt eine je Abruf.

## Repro

Am Live-Hub am 21.12.2026, Evo anderweitig in Nutzung. Repro-Weg: Hub-API
(`curl` mit kurzem Token) und `journalctl`.

1. `GET /api/settings/inference` →
   `{"bound":true,"url":"http://<evo>:8100/v1","model":"halogen-qwen3.8-…","probe":{"ok":false,"detail":"HTTP 502"}}`
2. `POST /api/inference/ask` mit `{"text":"ping"}` → 502
   `{"error":"Inferenz nicht erreichbar (Modell HTTP 502)"}`
3. `GET /api/inference/sources` → Quelle `evox2-halogen` mit
   `"status":{"ok":false,"error":"fetch failed"}`
4. `journalctl --user -u ancientvoid-hub.service --since '-1 min' | grep inference`

**Ergebnis:** wie unter „Gesehen". Häufigkeit: immer, solange der Dienst
so antwortet.

### Was tatsächlich unten war (direkt gemessen)

| Dienst auf dem Evo | Antwort |
|---|---|
| Spracheingabe (8094, `/health`) | 200 — erreichbar; `GET /api/stt` meldet zu Recht `available: true` |
| Modell-Server halogen (8100, `/v1`) | erreichbar, `/models` und `/chat/completions` liefern **HTTP 502** — belegt |
| Vision für Medien (8095) | keine Verbindung |
| qwen3-coder (8081) | keine Verbindung |
| Metrik-Weiterleitung (lokal 18099) | keine Verbindung — Quelle der Journal-Warnung |

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `2b4604bed` (Live-Stand beim Befund) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Hub-API, Journal |

## Logs

```text
GET /api/settings/inference → {"bound":true,"url":"http://<evo>:8100/v1","model":"halogen-qwen3.8-flash-next-uncensored-iq4xs","probe":{"ok":false,"detail":"HTTP 502"}}
POST /api/inference/ask   → 502 {"error":"Inferenz nicht erreichbar (Modell HTTP 502)"}
GET /api/inference/sources → … "status":{"ok":false,"error":"fetch failed"}

2026-12-21T14:23:21.026Z warn inference: inference: evox2-halogen — fetch failed
2026-12-21T14:23:22.984Z warn inference: inference: evox2-halogen — fetch failed
2026-12-21T14:23:25.061Z warn inference: inference: evox2-halogen — fetch failed   (alle 2 s)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/inference/inference-model.test.ts` („totes Modell: 502 mit Grund") | grün — prüft nur „HTTP 500" als Teilstring |
| Integration | `apps/hub/test/features/media/media-jobs.test.ts` | kein Fall mit klarer Schritt-Meldung |
| Unit | `apps/hub/test/features/inference/inference-tracker.test.ts` | keine Aussage über die Zahl der Warnungen |

**Ohne Fix rot sein muss:** die Probe und die Frage bei HTTP 502 und bei
keiner Verbindung (Satz statt `HTTP 502` / `fetch failed`); ein Medien-
Schritt bei 503 und bei verworfener Verbindung; der Tracker nach drei
fehlgeschlagenen Abrufen mit einer Warnung.

## Eingrenzung

- `apps/hub/src/features/inference/presentation/inference.routes.ts:103–118`
  — Probe: `detail: \`HTTP ${res.status}\`` bzw. die rohe Fehlermeldung.
- `inference.routes.ts:149–151` — Frage: `Inferenz nicht erreichbar (${reason})`
  mit `reason` = erste Zeile der Ausnahme (`Modell HTTP 502`,
  `fetch failed`).
- `apps/hub/src/features/media/application/models.ts:54, 83, 126` —
  `… ${res.status}` oder rohe Netzfehler; `jobs.ts:270–273` übernimmt sie
  unverändert in Schritt und Auftrag.
- `apps/hub/src/features/inference/application/tracker.ts:155–157` —
  `logger.warn` in jedem Abruf, solange die Quelle fehlschlägt.

Die Spracheingabe ist nicht betroffen: Sie prüft die Erreichbarkeit
(BUG-0214) und sagt im Fehlerfall „Spracherkennung nicht erreichbar …
bitte tippen."

**Behoben mit [PR #1589](https://github.com/securesight-ai/AncientVoid/pull/1589)**
(gemergt als `f1ca9b1f1`, im Rollout am 21.12.2026 um 20:19Z live): Ein Satz
aus Dienst, Ziel und Zustand — belegt (HTTP 5xx), abweisend (HTTP 4xx,
Schlüssel) oder nicht erreichbar — mit der Folge. Die Modell-Frage nennt
ihn in Probe und Fehler, der Medien-Auftrag im Schritt (bei den
Bildbeschreibungen der Grund hinter der Zahl), der Tracker in der
Quellenliste; das Journal warnt nur zum Zustandswechsel, erinnert alle
fünf Minuten und meldet das Comeback. Am Live-Hub belegt (Evo belegt):
`Modell „halogen-qwen3.8-…“ auf 100.65.133.28:8100 meldet HTTP 502 —
belegt oder überlastet; die Frage ist gerade nicht möglich.` — und genau
eine Inferenz-Warnung seit dem Start statt eine je 2 s. Tests:
`inference-model`, `inference-tracker`, `media-jobs` — ohne Fix rot.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [1588](https://github.com/securesight-ai/AncientVoid/issues/1588)
- [x] `bugfix` — [PR #1589](https://github.com/securesight-ai/AncientVoid/pull/1589)
