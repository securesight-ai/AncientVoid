# EPIC-P131 T131.9 — In der App am Evo: zwei Modelle antworten, die Seite zeigt wandernde Echtzeitwerte

Nachweis für AC-P131-3, AC-P131-4, AC-P131-10, AC-P131-12 und AC-P131-15. **Funktionsnachweis, keine
Benchmark:** Die Zahlen belegen, dass die Seite am echten Evo live Werte je Modell zeigt und dass sie sich
zwischen Abrufen ändern; sie sind keine Modell-Messreihe (die bleibt beim
[Modellvergleich 23.12.](2026-12-23-evo-modellvergleich-spezial-engines.md)).

## Prüfstand

| | |
|---|---|
| Datum | 2027-01-01, 07:38–07:39 UTC (Lauf 1) und 07:45–07:46 UTC (Lauf 2) |
| Maschine | EVO-X2 (AMD Strix Halo, 120 GiB Grafikspeicher), Pool `ancientvoid-models`; Brücke `ancientvoid-evo` auf `127.0.0.1:18340` am Hub-Rechner |
| Software | Test-Hub aus dem E2E-Werkzeug (`e2e/support/hub.ts`), `main 6b2ae5c44`, Node 26.15.1, Playwright Chromium, Projekt „mobile“, 390×844; Brücke und Pool im Stand vom 29.12.2026 (vor BUG-0520/0521) |
| Konfiguration | `inference.engines`: Halogen-Eintrag der Live-Konfiguration unverändert plus `{ "id": "evo", "kind": "pool", "url": "http://127.0.0.1:18340", "label": "Evo" }`; `intervalSec: 1` |
| Modelle | Gemma 4 12B (`google/gemma-4-12B-it`, Plan 24 GiB) · Muse Glimmer 1.5 30B (`meta-models/Muse-Glimmer-1.5-30B`, Plan 24 GiB, Denken `low`) |
| Messwerkzeug | Wegwerf-Spec mit `hubOptions.inference` gegen die echte Brücke; Aufzeichnung alle 0,5 s von `GET /api/inference/sources` am Test-Hub, dazu Heldenzeile und Karten als Text und Screenshots; Antworten über `POST /v1/chat/completions` der Brücke |
| Ruhe | nicht geregelt, Load nicht aufgezeichnet — Entwicklungsschreibtisch mit laufenden Sitzungen; deshalb Funktionsprobe |
| Wiederholungen | zwei Läufe (Lauf 1 mit Kaltstart beider Modelle, Lauf 2 mit geladenen Modellen); je Lauf ein Parallellauf — keine Streuungsmessung |
| Der Live-Hub | lief während beider Läufe unberührt weiter (`a70167f7`, ohne `pool`-Eintrag) |

## Kommando

```bash
P131_OUT=/tmp/opencode/p131/lauf2 npx playwright test e2e/specs/zz-p131-live-evo-wegwerf.spec.ts --project=mobile --workers=1
```

Der Spec wird nicht committet (Wegwerf-Spec); Rohdaten und Screenshots liegen im Arbeitsordner der Session
(`output/p131/`, Karten im Chat) — hier stehen die Zahlen aus derselben Ausgabe.

## Rohzahlen (Lauf 2)

**Vorwärmen über die Hub-Route** (derselbe Weg wie die Oberfläche): 200 mit `ready` für beide Modelle.

**Zwei Antworten zugleich** (je „Zähle von 1 bis 400 …“, `max_tokens` 900):

| | Gemma 4 12B | Muse Glimmer 1.5 30B |
|---|---|---|
| Erster Beitrag beim Klienten | 273 ms | 253 ms |
| Dauer des Stroms | 30,1 s | 38,6 s |
| Schluss | `length` nach 900 Token, 232 Stücke | `stop` nach 401 Zeilen (400 Zahlen + „Ende“), 119 Stücke |
| Zeit bis zum ersten Stück (Zeile aus dem Stromweg) | 311 ms | 1,12 s |
| Decode der ganzen Antwort (Zeile) | 30,5 tok/s | 23,3 tok/s |
| Belegt (KFD) | 7,4 GiB | 21,8 GiB |

**Was die Seite während der Antwort zeigte**, in Reihenfolge der Abrufe (je ≈ 1 s Abstand im Takt des Hubs):

| | Gemma 4 12B | Muse Glimmer 1.5 30B |
|---|---|---|
| „Decode jetzt“ (tok/s) | 0 → 34,0 → 32,0 → 29,0 → 28,1 → 28,0 → 31,1 → 27,9 → 32,0 → 0 | 0 → 8,0 → 18,0 → 24,0 → 24,0 → 16,0 → 16,1 → 24,0 → 24,0 → 32,0 → 40,0 |
| „Antwort läuft seit …“ | 2,5 s → 6,5 s → 10,5 s → 14,5 s → 18,5 s → 22,5 s → 26,5 s → 28,5 s | 0,5 s → 4,5 s → 6,5 s → 8,5 s → 12,5 s → 16,5 s → 20,5 s → 22,5 s → 24,5 s → 28,5 s → 30,6 s → 32,5 s → 34,5 s |
| Erstes Stück nach (im Hinweis) | 0,31 s | 1,12 s |
| Stücke im Hinweis | 19 → 51 → 84 → 115 → 146 → 176 → 207 → 222 | 0 → 10 → 15 → 21 → 32 → 42 → 53 → 58 → 64 → 74 → 82 → 91 → 100 |
| „Output gesamt“ | 948 → 1.076 → 1.194 → 1.318 → 1.442 → 1.562 → 1.686 → 1.746 → 1.801 | 903 → 942 → 1.030 → 1.118 → 1.198 → 1.286 → 1.374 → 1.422 → 1.494 → 1.574 → 1.737 |
| Karte „Im Moment“ | Zustand aktiv · Phase execute · läuft parallel 1 · Laufzeit 2,5 s | (im selben Takt) |
| Alter der Tafel auf der Seite | „Daten 2 s alt“ | — |
| Zustandszeile | aktiv · belegt 7,4 GiB von 24 GiB Plan · seit 07:38:16 UTC | aktiv · belegt 21,8 GiB von 24 GiB Plan · seit 07:38:23 UTC |

Die drei ungeladenen Modelle (Qwen4 35B A3B, Inkling 2 Mini, NemoChonk Nano 95B) meldeten währenddessen
kein Tempo (`decodeTokS: null`). Der Halogen-Chip der Live-Konfiguration stand auf „nicht erreichbar“
(auf 18099 antwortet am Hub-Rechner nichts).

**Nach der Antwort** („Letzte Anfragen“): Gemma `08:45:53 — 900 — 30,5 — 311 ms` und `08:38:48 — 900 —
41,1 — 234 ms`; Muse `08:46:02 — 868 — 23,3 — 1,1 s` und `08:38:55 — 868 — 31,1 — 676 ms`.

## Streuung und Ausreißer

Keine Wiederholungen im engeren Sinn. Die Decode-Werte auf der Seite schwanken je Modell um Faktor 1,4
(Gemma 27,9–34,0 tok/s) bis 5 (Muse 8,0–40,0 tok/s) über eine Antwort — das ist der Verlauf der Antwort
(Anlaufen, geteilte Grafikprozessor bei zwei parallelen Antworten), keine Messstreuung. Muse spricht mit
Denkstufe `low` zuerst im Argument (`reasoning_content`): 119 Stücke auf 401 Zeilen, die Zeit bis zum ersten
Inhalt-Stück ist mit 1,12 s entsprechend länger. Die Zeile aus dem Stromweg (30,5 / 23,3 tok/s über die ganze
Antwort) und der Sekundentakt der Engine (bis 34,0 / 40,0 tok/s) unterscheiden sich by design — die Seite
nennt beides getrennt.

## K7 nebenbei (Lauf 2)

Der Test-Hub von Lauf 2 war ein frischer Prozess mit leerem Request-Store. „Letzte Anfragen“ zeigte gleich
die Zeilen von Lauf 1 (08:38): Der Adapter übernimmt die letzten Antworten aus der Tafel des Pools in seinen
Store (AC-P131-12). Voraussetzung ist, dass das Modell geladen bleibt — die Tafel ist flüchtig (P118 §3.2).

## Was das nicht sagt

- **Keine Benchmark.** Kurzer Prompt (43 bzw. 170 Eingabe-Token), 900 Token bzw. 401 Zeilen, zwei parallele
  Antworten auf einem Gerät; die Zahlen vom 23.12. bleiben die Vergleichswerte.
- **Nicht am Live-Hub.** Der Nachweis lief an einem Test-Hub mit demselben Inferenz-Code wie der Live-Hub
  (`a70167f77`), aber ohne dessen Konfiguration, Last und übrige Features. Am Live-Hub fehlt der `pool`-Eintrag
  (P000 T000.92).
- **Kein Handy.** Playwright Chromium 390×844 auf dem Desktop; Schrift und Zeichen auf dem echten Gerät sind
  nicht geprüft — das Laden-Zeichen am Chip war hier ein Ersatzzeichen-Kasten (BUG-0522).
- **Keine Aussage zum Vermittler-Takt am Live-Hub** (AC-P131-9): gezählt nur an der Attrappe (`bridge.test.mjs`).
- **Ruhe nicht geregelt:** Zeiten (30,1 s / 38,6 s Dauer der Ströme) sind keine Latenz-Messung.

## Befunde des Laufs

| | | |
|---|---|---|
| BUG-0520 | Lauf 1 | Der erste Vorwärm-Auftrag über die Hub-Route: 503 „Evo-Brücke oder Modell nicht verfügbar“, das Modell lud trotzdem (4,4 s). Die Brücke hielt Halogen für laufend (Merker stimmte seit 30.12. nicht mehr) und schrieb vor dem Kopf. Behoben in PR #2120. |
| BUG-0521 | Lauf 1 | „lädt · belegt 0,0 GiB von 24 GiB Plan“ beim Laden. Behoben in PR #2122. |
| BUG-0522 | Lauf 1 | Das Laden-Zeichen am Chip („⟳“) ist im Test-Browser ein Ersatzzeichen-Kasten. Am Handy zu prüfen. |
| Beobachtung | Lauf 2 | Die Zeile „Antwort läuft seit …“ steht unter „Was diese Quelle nicht meldet“; die Laufzeit steht auch als Zahl in der Karte „Im Moment“. |

Lauf 1 (07:38 UTC) zeigte zusätzlich den Wechsel `verfügbar → lädt → aktiv` aus Sicht des Hubs (Gemma lädt
3,5 s, Muse 8 s) und dasselbe Muster der Werte (Gemma 52,9 → 56 → 52,3 → 52 → 56 → 36 → 28 → 31,9 → 32 → 28;
Muse 24 → 13 → 39,3 → 40 → 48 → 32 → 24 → 23,9 → 16 → 24 → 40,1 → 40).
