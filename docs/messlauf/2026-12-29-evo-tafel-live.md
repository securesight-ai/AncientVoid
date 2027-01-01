# EPIC-P131 T131.9 — Live am Evo: Kaltstart, Antwort je Modell, Parallellauf zweier Modelle in der Tafel

Messung am echten Evo im Fenster des Nutzers („der Evo wird gerade nicht aktiv genutzt“), über die
Brücke auf dem Hub-Rechner (`GET /v1/status`, `GET /v1/status/<id>`, `POST /v1/warm`,
`POST /v1/chat/completions`). Rohdaten: Session-Temp des Agenten
(`evo-live-2026-12-29-parallellauf.log`, `evo-strom-mit-injektion.txt`); die Zahlen hier sind aus
derselben Ausgabe abgeschrieben.

## Prüfstand

| | |
|---|---|
| Datum | 2026-12-29, 21:10–21:19 UTC (Auslieferung 22:10 MEZ, Messung 22:18 MEZ) |
| Maschine | EVO-X2 (evox2-securesight, AMD Strix Halo, 120 GiB Grafikspeicher), Pool `ancientvoid-models` |
| Hub-Rechner | omarchy, Brücke `ancientvoid-evo` auf `127.0.0.1:18340` |
| Software | Stand `9b989c39f` (Zweig `fix/evo-install-module`, PR #2054): Pool mit Stromzähler, Metrik-Leser, usage-Einspeisung; Brücke mit frischem Lesen bei Auftrag. `loom-serve` 0.3.0 (Katalog `scripts/evo/catalog.mjs`) |
| Modelle | Gemma 4 12B (`google/gemma-4-12B-it`, Anschluss 18341, Plan 24 GiB) · Muse Glimmer 1.5 30B (`meta-models/Muse-Glimmer-1.5-30B`, Anschluss 18344, Plan 24 GiB, Denken `low`) |
| Messwerkzeug | Treiber in Python (urllib): Vorwärmen, Chat-Strom, Tafel-Sonde je 1,0 s (Abstand durch die Antwortzeit ≈ 1,25 s); die Brücke liest den Pool unter Last im Sekundentakt |
| Ruhe | nicht geregelt — nur diese Messung lief; keine andere Session auf dem Evo (`ps -C loom-serve` vor dem Laden leer) |
| Wiederholungen | je ein Lauf (Kaltstart je Modell: 2 Läufe — erster kalt, zweiter mit warmem Gewichts-Cache; Antwort je Modell: 2 Läufe; Parallellauf: 1 Lauf) — Funktionsnachweis, keine Streuungsmessung |

## Rohzahlen

**Kaltstart (Vorwärmen bis `ready`, inklusive Probelauf):**

| Modell | 1. Laden (kalt, 21:11 UTC) | 2. Laden (Gewichte im Cache, 21:18 UTC) | belegt (KFD) |
|---|---|---|---|
| Gemma 4 12B | 4,21 s | 3,15 s | 7,4 GiB |
| Muse Glimmer 1.5 30B | 5,95 s (21:14) | 3,63 s | 21,8 GiB |

Pool-Journal: `evo ready gemma-4-12b 3956 ms, belegt 7.4 GiB`. `prove()` beantwortete `usage_strom`
für beide Modelle mit **ja**.

**Eine echte Antwort je Modell (Tafel-Zeile aus dem Stromweg, Token aus der Engine):**

| Modell | Dauer | bis zum 1. Stück | Stücke | Ausgabe-Token | Eingabe-Token | Schluss |
|---|---|---|---|---|---|---|
| Gemma 4 12B | 1,47 s | 0,073 s | 36 | 50 | 25 | stop |
| Muse Glimmer 1.5 30B | 2,62 s | 0,488 s | 27 | 94 | 154 | stop |

**Parallellauf — beide Modelle antworten zugleich (je „Zähle von 1 bis 80“, `max_tokens` 200), Tafel je Sekunde:**

| t (s) | Gemma `ausgabeToken` | Gemma `tempoTokS` | Gemma aktiv/phase | Muse `ausgabeToken` | Muse `tempoTokS` | Muse aktiv/phase |
|---|---|---|---|---|---|---|
| 0,2 | 51 | — | 0 / idle | 95 | — | 0 / idle |
| 1,44 | 88 | — | 1 / execute | 99 | — | 1 / execute |
| 2,7 | 148 | 60,1 | 1 / execute | 122 | 23,0 | 1 / execute |
| 3,95 | 251 | — (fertig) | 0 / idle | 220 | 56,1 | 1 / execute |

Raten aus Zähler-Deltas der Engine (Fenster ≈ 1,25 s): Gemma **29,8 → 47,6 → 82,4 tok/s**, Muse
**3,2 → 18,3 → 78,4 tok/s**. Zeilen je Antwort: Gemma 200 Token in 51 Stücken, Muse 200 in 30 Stücken,
beide `finish: length`. `aktiv` je Modell höchstens 1.

**Echtzeit während einer einzelnen Antwort (Gemma, 21:13 UTC):** Tafel `aktiv=1`, `tok/s=100`
(Zähler 1 → 206 in ≈ 2 s), Stromweg 25,3 Stücke/s, `laufend` 32 Stücke nach 1,6 s.

## Streuung und Ausreißer

Keine Wiederholungen im engeren Sinn: Die Kaltstarts streuen 3,2–6,0 s (kalt gegen Cache), die
Rate steigt innerhalb jeder Antwort (Prefill und Start in den ersten Fenstern), das letzte Fenster
liegt bei 78–82 tok/s für beide Modelle gleichzeitig. `Tafel.tempoTokS` zeigt im ersten Sekundentakt
`null` (braucht zwei Lesungen der Engine) und hinkt den Rohdeltas um etwa einen Takt.

## Was das nicht sagt

- **Keine Benchmark-Zahlen.** Kurze Prompts (25–154 Eingabe-Token), 200 Ausgabe-Token, eine
  Wiederholung; die 23.12.-Messreihe (Gemma 50, Muse 52 tok/s einzeln, andere Prompts) bleibt die
  Vergleichszahl. Dass beide Modelle parallel **schneller** erscheinen, liegt an den kurzen Prompts
  und dem Zählfenster, nicht an geteilter GPU.
- **Zähler springen in Stücken.** loom-serve meldet mehrere Token je Stromstück; über 1,25 s ist die
  Rate grob. Die Seite zeigt deshalb das Delta der Engine aus 1 s und die exakte Zeile je Antwort.
- **Nur zwei Modelle.** Qwen4, Inkling und NemoChonk nicht geladen; Halogen lief nicht.
- **Bridge-Takt:** Die Sonse ging über die Brücke (Zwischenspeicher, unter Last 1 s), nicht direkt an
  den Pool — die Zeitstempel tragen diese Latenz.
- **„In der App“ fehlt:** Der Live-Hub steht noch auf dem Stand vor T131.2–T131.8 (Rollout blockiert:
  uncommittete Arbeit einer anderen Session im Live-Checkout). Die Werte sind an der Brücke belegt,
  nicht als Screenshot der Seite.
  → **Nachtrag 1.1.2027:** In der App nachgeholt ([Messlauf](2027-01-01-p131-live-in-der-app.md)); die
  Aussage zum Live-Hub stimmte damals schon nicht mehr — er lief seit 29.12. 23:42 UTC mit dem Code.
