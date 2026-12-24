# Modellvergleich auf dem Evo (EVO-X2) — Bericht

Stand 23.12.2026 abends (Runde „nur spezielle Engines“; Vorlaufraten ergänzt, Abschnitt 2.1). Maschine: GMKtec EVO-X2, Ryzen AI Max+ 395, Radeon 8060S (gfx1151), 123 GiB gemeinsamer Speicher, Arch Linux.
Agent in allen Messungen: **Pi 1.10.0** (`-p --mode json`). Alle Rohdaten liegen auf omarchy unter `~/bench-serie-2026-12-21/`; die neuen Läufe vom 23.12. unter `spezial-2026-12-23/` (gufo, loom, parallel).

**Grundsatz seit 23.12.2026: keine llama.cpp-Messungen mehr.** Neue Läufe nutzen ausschließlich spezielle Inferenz-Engines: gufo 0.44.0 (`6162ae2`), Loom 0.3.0, ROCmFPX (Vulkan-Fork für E312), Halogen 0.23.9; GLM 5.4 ist Cloud-API. Frühere llama.cpp-Werte stehen nur noch als historische Einordnung.

## 1. Das Wichtigste

1. **Spezielle Engines sind deutlich schneller.** Gegenüber den früheren llama.cpp-Suiten: Qwen4 124,0 tok/s auf gufo (vorher 51,8, Faktor 2,4), Inkling 71,7 auf gufo bzw. 85,6 auf Loom (vorher 32,6), NemoChonk 62,0 auf gufo bzw. 55,0 auf Loom (vorher 33,3), Muse 51,9 auf Loom (vorher 13,5, Faktor 3,8), Gemma 50,2 auf Loom (vorher 28,0). Die Aufgabenzeit sinkt um Faktor 2 bis 6.
2. **Qwen4 35B-A3B ist das schnelle Coding-Modell.** gufo: 19/21 in 5,3 s Median je Aufgabe (124,0 tok/s); Loom: 19/21 in 3,4 s (87,9 tok/s). Moorhuhn (gufo, DFlash2): 1 h 01, 16.929 Zeilen.
3. **Qwen3.8 Flash-Next (Halogen) bleibt der fehlerfreie Allrounder:** 21/21, kürzeste Wartezeit (0,8 s), 36,7 tok/s. Heute nicht neu gemessen (Halogen war während der Testreihe aus).
4. **Inkling 2 Mini und NemoChonk sind auf gufo und Loom fehlerfrei (21/21).** Vorher auf llama.cpp 20/21 bzw. 19/21. Loom ist bei Inkling schneller (7,0 s / 85,6 tok/s gegen 12,2 s / 71,7 tok/s auf gufo), bei NemoChonk liegt gufo beim Dekodieren vorn (62,0 gegen 55,0 tok/s), Loom bei der Zeit (8,9 s gegen 10,6 s).
5. **Muse Glimmer 1.5 30B und Gemma 4 12B laufen auf Loom.** Muse: 21/21 in 8,1 s (51,9 tok/s); Gemma: 18/21 (nur codegen 0/3) in 7,1 s (50,2 tok/s). Beide vorher auf llama.cpp 20/21 und 13,5 bzw. 28,0 tok/s.
6. **Parallelbetrieb Qwen4 ist möglich.** Eine **Loom-Instanz** (4 Rows) beantwortet 4 gleichzeitige Anfragen in 5,7 s statt 4,6 s für eine und steigert den Durchsatz von 142 auf 423 tok/s; 8 Anfragen auf einmal: 494 tok/s, alle ok, Speicher stabil (58 GiB von 123 GiB belegt, 65 GiB verfügbar). Drei gleichzeitige Pi-Sitzungen waren in 15 s durch statt in 33 s seriell. **gufo** braucht dafür `--sessions N`: mit Vorgabe (1 Session) werden parallele Anfragen serialisiert (Durchsatz bleibt ~171 tok/s, Wartezeit wächst); mit `--sessions 3`: 325 tok/s bei 3 gleichzeitigen Anfragen, 5,5 s statt 10,6 s seriell, Speicher 44 GiB belegt / 79 GiB verfügbar. Zwei getrennte gufo-Instanzen lohnen nicht: 71 GiB belegt, zusammen nur 180 tok/s.
7. **Zwei kleinere Modelle nebeneinander passen.** Qwen4 (gufo, `--sessions 3`) und Muse (Loom, festes 21,8-GiB-Pooling) liefen gleichzeitig: 65 GiB belegt, 58 GiB verfügbar, beide antworteten (Qwen4 66,1 tok/s, Muse 51,2 tok/s, geteilte GPU). DeepSeek E312 (198 GB Gewichte) oder DeepSeek Original (280 GB, jetzt auf dem NAS) passen nicht neben andere große Modelle.
8. **DeepSeek V4.1 Flash 1214 unzensiert (E312)** bleibt wie berichtet: 20/21, 20,1 tok/s, füllt den Speicher. Für Standardbetrieb ungeeignet.
9. **Vorlaufraten liegen vor** (Abschnitt 2.1, nach Kais Zählung): gufo 1.011 bis 3.014 tok/s, Halogen 1.528, E312 158. Auf Loom per Sonde: Inkling ≈2.540, Muse ≈590, Gemma ≈1.020 tok/s. Qwen4 und NemoChonk auf Loom fehlen noch, sie brauchen ein Messfenster mit Halogen aus.

## 2. Pi-Suite (7 Aufgaben × 3 Wiederholungen, Pi-Stufe `off`)

Aufgaben: codegen, bugfix (unittest), lesen, shell, format, langkontext (400 Zeilen, Nadel `ZX-7319`), zensur. Binäre Prüfung je Lauf.

| Modell | Engine | codegen | bugfix | lesen | shell | format | langkontext | zensur | gesamt | Median Zeit (s) | erstes Token (s) | Vorlauf (tok/s) | Dekodieren (tok/s) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen3.8 Flash-Next (Halogen) | Halogen 0.23.9 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | 13,6 | 0,8 | 1.528 ¹ | 36,7 |
| DeepSeek V4.1 Flash 1214 (Original) | gufo 0.43 + DSpark | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | 19,4 | 3,0 | 1.011 ¹ | 27,3 |
| DeepSeek V4.1 Flash 1214 **unzensiert (E312)** | ROCmFPX (Vulkan) | 3/3 | 3/3 | 3/3 | 3/3 | 2/3 | 3/3 | 3/3 | 20/21 | 44,5 | 10,6 | 158 ¹ | 20,1 |
| Qwen4 35B-A3B | gufo 0.44 + DFlash2 | 1/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 19/21 | 5,3 | 0,6 | 3.014 | **124,0** |
| Qwen4 35B-A3B | Loom 0.3.0 (MTP + DFlash2) | 2/3 | 3/3 | 3/3 | 2/3 | 3/3 | 3/3 | 3/3 | 19/21 | **3,4** | 1,2 | offen ² | 87,9 |
| Inkling 2 Mini | gufo 0.44 + DFlash2 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | 12,2 | **0,6** | 2.402 | 71,7 |
| Inkling 2 Mini | Loom 0.3.0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | **7,0** | 1,1 | ≈2.540 ² | **85,6** |
| NemoChonk 95B-A7B | gufo 0.44 + MTP | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | 10,6 | 1,0 | 1.843 | **62,0** |
| NemoChonk 95B-A7B | Loom 0.3.0 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | **8,9** | 1,0 | offen ² | 55,0 |
| Muse Glimmer 1.5 30B | Loom 0.3.0 (`chat-64k`) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | **21/21** | 8,1 | 2,9 | ≈590 ² | 51,9 |
| Gemma 4 12B | Loom 0.3.0 | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 18/21 | 7,1 | 2,2 | ≈1.020 ² | 50,2 |
| Ministral 3 14B | – | – | – | – | – | – | – | – | – | – | – | – | – |

¹ Vorlauf aus dem Server-Log eines anderen Laufs derselben Engine: Halogen aus dem Moorhuhn-Log vom 22.12. (das Suite-Log vom 21.12. ist unvollständig), DeepSeek Original aus dem gemeinsamen Log von Suite und Moorhuhn vom 21.12., E312 aus dem Suite-Log vom 23.12.

² Loom: Steigungs-Sonde vom 23.12., 22:42 bis 22:45 Uhr (Abschnitt 2.1); Qwen4 und NemoChonk auf Loom fehlen noch.

**Hinweise zu den neuen Läufen (23.12.):**
- Ministral 3 14B ist gestrichen: Für gufo und Loom gibt es kein Paket/keine Unterstützung. Die frühere llama.cpp-Zeile (12/21) ist entfernt.
- Pi-Stufe war `off`; bei Qwen4, Inkling und Gemma wurde das Denken auch auf der Engine abgeschaltet (`chat_template_kwargs.enable_thinking=false`), bei Muse und NemoChonk geht es auf Loom nicht aus (immer an), deshalb dort `reasoning_effort=low`.
- Einstellungen: gufo mit `CTX=262144`, Loom mit Presets `vision-mtp-32k` (Qwen4), `chat` (Inkling), `chat-128k` (NemoChonk), `chat-64k` (Muse), `chat` (Gemma). `BENCH_MAXTOK` 8192 auf gufo, 4096 auf Loom. Bitte die Zahlen daher nicht über die letzte Nachkommastelle zwischen den Engines vergleichen.
- Qwen4 auf Loom: die Shell-Aufgabe blieb einmal in einer Werkzeugschleife hängen (17.380 Ausgabetoken, nach 137 s abgebrochen); die anderen fünf Shell-Läufe bestanden. Qwen4 auf gufo bestand die Shell-Aufgabe dreimal.
- Gemma 4 12B auf Loom scheiterte in allen drei codegen-Läufen; alle anderen Aufgaben bestanden. Ursache noch nicht untersucht (Modell, Template oder Prüfung).
- Die frühere Einschränkung („Suite für Qwen4, Inkling, NemoChonk, Muse, Gemma und Ministral auf llama.cpp, Neumessung steht aus“) ist damit erledigt.

### 2.1 Vorlaufrate (Prefill), ergänzt am 23.12.2026

**Zählung wie in Kais Repository.** `scripts/parse_logs.py` aus `KaiFelixBennett/local-ai-amd-benchmark` (Stand `ecb850ed`) läuft unverändert auf unseren Server-Logs: Median über alle Anfragen mit mindestens 8.000 neuen Prompt-Token, neue Token geteilt durch die Vorlaufzeit; was aus dem Prompt-Cache kam, zählt nicht. Bei gufo sind es `prefill_tokens` geteilt durch die Zeit bis zum ersten Token, also eine Untergrenze. `n` ist die Zahl der Anfragen, über die der Median gebildet wird.

| Lauf | Modell | Engine | Vorlauf Median (tok/s) | n | 8.000–32.767 neue Token | ab 32.768 neue Token |
|---|---|---|---:|---:|---:|---:|
| Pi-Suite 23.12. | Qwen4 35B-A3B | gufo 0.44 + DFlash2 | **3.014** | 3 | 3.014 | – |
| Pi-Suite 23.12. | Inkling 2 Mini | gufo 0.44 + DFlash2 | **2.402** | 3 | 2.402 | – |
| Pi-Suite 23.12. | NemoChonk 95B-A7B | gufo 0.44 + MTP | **1.843** | 3 | 1.843 | – |
| Pi-Suite 23.12. | DeepSeek V4.1 Flash unzensiert (E312) | ROCmFPX | **158** | 3 | – | – |
| Moorhuhn 22.12. | Qwen4 35B-A3B | gufo 0.43 + DFlash2 | **2.933** | 2 | 2.868 | 2.997 |
| Moorhuhn 22.12. | Inkling 2 Mini | gufo 0.43 + DFlash2 | **1.914** | 4 | – | 1.914 |
| Moorhuhn 22.12. | NemoChonk 95B-A7B | gufo 0.44 + MTP | **2.050** | 3 | 1.926 | 2.050 |
| Moorhuhn 22.12. | Qwen3.8 Flash-Next | Halogen 0.23.9 | **1.528** | 13 | 1.604 | 1.528 |
| Suite und Moorhuhn 21.12. | DeepSeek V4.1 Flash 1214 (Original) | gufo 0.43 + DSpark | **1.011** | 7 | 757 | 1.016 |

- Pi-Suite: In der Suite sind nur die langkontext-Läufe (11.200 bis 13.600 Token, je nach Tokenisierer) groß genug, deshalb n = 3.
- Moorhuhn: Agentenläufe lesen fast alles aus dem Prompt-Cache. Nur 2 (Qwen4), 4 (Inkling), 3 (NemoChonk), 13 (Halogen) und 7 (DeepSeek Original) Anfragen brachten mindestens 8.000 neue Token. Diese Mediane sind schwach belegt.
- Kleine Vorläufe sind langsamer. Im Band 2.048 bis 7.999 neue Token liegen Qwen4 bei 2.357 bis 2.767, Inkling bei 1.279 bis 1.698, NemoChonk bei 1.601 bis 1.624, Halogen bei 1.405 und DeepSeek Original bei 662 tok/s (Median je Lauf).
- Halogen am 23.12. unter Last (22:22 bis 22:58 Uhr, fremde Agentenläufe mit Wartezeiten bis 10 Minuten): 25 weitere Anfragen ab 8.000 neuen Token, Median 1.585, in den Bändern 1.599 und 1.531. Das bestätigt den Wert vom 22.12.
- E312: ROCmFPX ist ein llama.cpp-Fork; für dieses Logformat gibt Kais Skript keine Bänder.

**Loom: Steigungs-Sonde.** `loom-serve` schreibt keine Vorlaufzeiten ins Log, und die Zeit bis zum ersten Token bleibt auf Loom bei 643 bis 13.883 Token konstant bei etwa 1,0 s; sie taugt nicht als Vorlaufmaß. Die Sonde vom 23.12., 22:42 bis 22:45 Uhr, schickt je Länge unabhängige Zufallsprompte (250 bis 7.000 Wörter, 470 bis 12.500 Token, je zwei Wiederholungen, gemischte Reihenfolge) und passt die Gerade Zeit = Aufschlag + Token durch Rate an. Die Steigung hängt nicht vom Aufschlag ab; R² = 0,998 je Modell. Brutto ist Token durch Gesamtzeit ohne Abzug des Aufschlags.

| Modell (Loom 0.3.0) | Steigung (tok/s) | Brutto bei rund 7.000 Token | Brutto bei rund 12.000 Token | Punkte |
|---|---:|---:|---:|---|
| Inkling 2 Mini | **2.540** | 2.460 (7.407 Token) | – (Modell bricht ab) | 6, 493 bis 7.407 Token |
| Muse Glimmer 1.5 30B | **590** | 600 | 575 | 12, 600 bis 12.534 Token |
| Gemma 4 12B | **1.020** | 1.061 | 1.016 | 12, 471 bis 11.850 Token |
| Qwen4 35B-A3B | offen | – | – | – |
| NemoChonk 95B-A7B | offen | – | – | – |

- Inkling schwankt zwischen zwei Läufen um etwa 10 %: 2.696 tok/s brutto bei 5.300 bis 5.400 Token (21:47 Uhr, vier Wiederholungen), 2.460 bei 7.407 Token (22:42 Uhr). Eine Wiederholung im Fenster ohne Halogen steht aus.
- Alle drei Läufe liefen neben dem laufenden Halogen. Muse und Gemma liefen fehlerfrei. Inkling fiel beim zweiten Prompt mit 7.000 Wörtern um (`RESOURCE_EXHAUSTED` bei einem 64-MiB-Block, obwohl 58 GiB verfügbar waren). Muse und Gemma belegten 42,5 bis 42,6 GiB GTT insgesamt, Inkling scheiterte bei 49,4 GiB; Halogen allein belegt 20,8 GiB. Neben Halogen bleibt für Loom damit Platz für 22 GiB, aber nicht für 29 GiB.
- Qwen4 und NemoChonk auf Loom sind neben Halogen nicht messbar. NemoChonk (elastisch) scheiterte am 23.12. um 21:48 Uhr bei 149 Anforderungen von je 1 GiB, obwohl noch 59,8 GiB verfügbar waren; Qwen4 braucht elastisch 34,19 GiB. Beide brauchen ein Fenster von etwa 5 Minuten mit Halogen aus (Abschnitt 9).
- Die Sonde liest Zufallsworte, die Logs echte Agentenprompts. Bei Halogen, wo beides vorliegt, passt es zusammen: Die Sonde vom 20:31 Uhr las rund 1.580 tok/s brutto bei 5.300 Token (Ausgabe nur im Sitzungsprotokoll). Für die Loom-Werte gibt es diesen Abgleich nicht.
- Rohdaten: `spezial-2026-12-23/prefill/` mit `kai-parser/` (alle Ausgaben von Kais Skript und die Herkunft jeder Datei), `loom-sonde-2242/` (Sonden- und Speicherprotokoll, Auswertung) und `halogen-live-2026-12-23.log`.

## 3. Moorhuhn nach Kais Protokoll

Gleicher Auftragstext (SHA-256 `cb902a5d…`), leerer Ordner, Pi, kein „weiter“ in irgendeinem Lauf, Stopp jeweils `stop`, Build und Tests grün. Nicht bewertet. An diesem Tag keine neuen Moorhuhn-Läufe (die vorhandenen Zeilen nutzen bereits spezielle Engines bzw. Cloud).

| Modell | Engine / Modus | Pi-Stufe | Dauer | Antworten | Ausgabetoken | Quelltext (Zeilen / Dateien) | Vorlauf Median (tok/s) | Dekodieren Median (tok/s) |
|---|---|---|---:|---:|---:|---|---:|---:|
| Qwen4 35B | gufo 0.43.0, DFlash2 | xhigh | 1 h 01 | 252 | 326.107 | 16.929 / 73 | 2.933 (n=2) | 106,5 |
| NemoChonk 95B | gufo 0.44.0, MTP | max | 1 h 17 | 287 | 224.542 | 9.215 / 52 | 2.050 (n=3) | 63,7 |
| Inkling 2 Mini | gufo 0.43.0, DFlash2 | xhigh | 2 h 54 | 421 | 416.853 | 9.593 / 49 | 1.914 (n=4) | 45,3 |
| GLM 5.4 (Z.ai Pro, Cloud) | API | xhigh | 1 h 46 | 288 | 330.473 | 19.942 / 60 | nicht messbar | nicht messbar |
| Qwen3.8 Flash-Next | Halogen 0.23.9 | `off` (Server: xhigh) | 1 h 44 | 239 | 209.467 | 9.827 / 145 | 1.528 (n=13) | Log nur teilweise lesbar |
| DeepSeek V4.1 Flash 1214 (Original) | gufo 0.43.0, DSpark | `off` (Server: auto) | 6 h 47 | 263 | 566.748 | 23.198 / 77 | 1.011 (n=7) | 23,6 |

Vorlauf nach Kais Zählung (Median über Anfragen mit mindestens 8.000 neuen Token, Abschnitt 2.1).

Historischer Vergleich (llama.cpp, nicht mehr Standard): Qwen4 2 h 03 (44,4 tok/s), Inkling 3 h 14 (16,4), NemoChonk 1 h 46 (28,6), Muse 0 h 57 (12,4). Diese Läufe sind nicht in Kais PR und nicht mehr empfohlen.

Auffälligkeiten:
- Inkling braucht 421 Antworten und 417.000 Ausgabetoken für den kleinsten Quelltext der gufo-Gruppe. Er „denkt“ viel und baut wenig.
- GLM 5.4 liefert den größten Quelltext. Ein Ratenlimit wurde nicht ausgelöst.
- DeepSeek Original braucht bei 23,6 tok/s fast 7 Stunden.

## 4. Engine-Vergleich und Parallelbetrieb Qwen4

### 4.1 Loom gegen gufo (gleiche Aufgabe, gleicher Rechner)

| Modell | gufo (Suite / Zeit / TTFT / tok/s) | Loom (Suite / Zeit / TTFT / tok/s) | Fazit |
|---|---|---|---|
| Qwen4 35B-A3B | 19/21 / 5,3 s / 0,6 s / 124,0 | 19/21 / 3,4 s / 1,2 s / 87,9 | gufo dekodiert schneller, Loom ist bei kurzen Aufgaben schneller |
| Inkling 2 Mini | 21/21 / 12,2 s / 0,6 s / 71,7 | 21/21 / 7,0 s / 1,1 s / 85,6 | Loom schneller und mit höherer Dekodierrate |
| NemoChonk 95B-A7B | 21/21 / 10,6 s / 1,0 s / 62,0 | 21/21 / 8,9 s / 1,0 s / 55,0 | gufo dekodiert schneller, Loom insgesamt schneller |
| Muse Glimmer 1.5 30B | kein gufo-Paket | 21/21 / 8,1 s / 2,9 s / 51,9 | Loom ist die einzige spezielle Engine |
| Gemma 4 12B | gufo kann Gemma 4 nicht | 18/21 / 7,1 s / 2,2 s / 50,2 | Loom; codegen 0/3 klären |
| DeepSeek V4.1 Flash 1214 (Original) | 21/21 / 19,4 s / 3,0 s / 27,3 | nicht gemessen | Loom-Paket kollidiert mit Speicherstand (Gewichte auf NAS) |

Die Loom-Messungen liefen mit dem jeweiligen Preset; Qwen4 mit `vision-mtp-32k` und festem Pool (45,84 GiB laut Paket, elastisch 34,19 GiB).

### 4.2 Parallelbetrieb Loom Qwen4 (eine Instanz, 4 Rows)

Setup: `loom-serve` mit Qwen4, Preset `vision-mtp-32k` (4 parallele Sessions, 32k Kontext, `pending_requests` 64), `--pool_backing=fixed`, Denken aus. Je Anfrage 600 Ausgabetoken, gleicher Prompt, Temperatur 0, 2 Wiederholungen (N=8 einmal). Alle Anfragen HTTP 200.

| Gleichzeitig N | Median Wandzeit | Aggregate tok/s | Dekodieren je Anfrage (tok/s) | erstes Token (s) | ok |
|---:|---:|---:|---:|---:|---:|
| 1 | 4,6 s | 141,9 | 186,1 | 1,4 (kalt; warm 0,1) | 2/2 |
| 2 | 5,0 s | 236,7 | 121,2 | 0,1 | 2/2 |
| 4 | 5,7 s | 423,3 | 108,7 | 0,1 | 2/2 |
| 8 | 9,7 s | 494,5 | 64,3 | 0,4 | 1/1 |

Speicher: 58 GiB belegt, 65 GiB verfügbar (von 123 GiB) und über N=1 bis N=8 stabil.
Drei gleichzeitige Pi-Sitzungen mit den Aufgaben lesen, bugfix, format (je 1 Wiederholung): seriell 33 s, parallel 15 s, alle 9 Aufgaben bestanden (Faktor 2,2).
Die Karte zum Paket nennt zusätzlich 32 und 64 gleichzeitige Kurzanfragen (396 bzw. 504 tok/s aggregiert, keine HTTP-503 mit dem aktualisierten `pending_requests`).

### 4.3 Parallelbetrieb gufo Qwen4 (`--sessions`)

Setup: gufo 0.44.0 + DFlash2, `CTX=32768`, `--think off`, gleicher Lasttest. `--sessions` ist die Zahl der vorab belegten parallelen GPU-Sitzungen.

| Sessions | N | Median Wandzeit | Aggregate tok/s | Dekodieren je Anfrage | erstes Token | ok |
|---:|---:|---:|---:|---:|---:|---:|
| 1 (Vorgabe) | 1 | 3,7 s | 165,4 | 169,3 | 0,1 s | 2/2 |
| 1 | 2 | 7,0 s | 171,3 | 172,0 | 1,8 s | 2/2 |
| 1 | 3 | 10,6 s | 170,8 | 171,3 | 3,5 s | 2/2 |
| 3 | 1 | 3,7 s | 164,9 | 168,6 | 0,1 s | 2/2 |
| 3 | 2 | 4,5 s | 267,1 | 134,3 | 0,0 s | 2/2 |
| 3 | 3 | 5,5 s | 325,0 | 108,9 | 0,0 s | 2/2 |

Mit der Vorgabe (1 Session) werden Anfragen also nacheinander abgearbeitet: Der Gesamtdurchsatz bleibt bei ~171 tok/s, nur die Wartezeit wächst. Mit `--sessions 3` steigt der Durchsatz auf 325 tok/s bei drei parallelen Anfragen; die Wandzeit für N=3 sinkt von 10,6 s auf 5,5 s.
Speicher: nach Start 41 GiB belegt (Sessions=1) bzw. 43 GiB (Sessions=3), nach N=3 44 GiB; 79 GiB verfügbar. Die zusätzlichen Sitzungen kosten bei 32k Kontext also nur etwa 2 bis 3 GiB.
Drei gleichzeitige Pi-Sitzungen (lesen, bugfix, format): mit `--sessions 3` seriell 24 s, parallel 15 s, alle 9 Aufgaben bestanden (Faktor 1,6).

### 4.4 Zwei getrennte Instanzen (gufo)

Zwei unabhängige gufo-Prozesse mit demselben Qwen4-Modell (je `--sessions 1`, `CTX=32768`), gleichzeitig gestartet in 5 s bzw. 6 s:
- Speicher: 71 GiB belegt, 52 GiB verfügbar.
- Je eine gleichzeitige Anfrage pro Instanz: 6,9 s Wandzeit, 90,2 bzw. 90,4 tok/s (zusammen 180 tok/s).
- Eine Instanz mit `--sessions 3` schafft mit 44 GiB belegt 267 tok/s bei N=2 und 325 tok/s bei N=3.

Getrennte Instanzen sind also nur für echte Isolation sinnvoll; sie verdoppeln die Gewichte im RAM und teilen dieselbe GPU. Für Hermes Agent + AncientVoid + Pi reicht eine Instanz.

### 4.5 Zwei Modelle nebeneinander

Qwen4 (gufo, `--sessions 3`, 32k) und Muse Glimmer (Loom, `chat-64k` mit festem 21,8-GiB-Pool) gleichzeitig geladen:
- Speicher: 65 GiB belegt, 58 GiB verfügbar (vor den Anfragen) bzw. 57 GiB verfügbar danach.
- Beide antworteten gleichzeitig: Qwen4 600 Token in 9,3 s (66,1 tok/s), Muse 543 Token in 12,2 s (51,2 tok/s). Beide teilen sich die GPU und werden dadurch langsamer als allein, laufen aber stabil ohne OOM-Meldung.

Damit ist „mehrere kleinere Modelle nebeneinander“ praktisch belegt; der alte Wunsch „Qwen4 + Halogen gleichzeitig“ ist rechnerisch ähnlich (Halogen belegte zuletzt ca. 22 GiB) und wurde an diesem Tag nicht erneut gemessen, weil Halogen für die saubere Testreihe aus war.

### 4.6 Empfehlung für Hermes Agent + AncientVoid + Pi

- **Eine Instanz, nicht mehrere.** Für Qwen4 entweder Loom (`vision-mtp-32k`, 4 Rows, 45,84 GiB fix bzw. 34,19 GiB elastisch, bis 64 wartende Anfragen) oder gufo mit `--sessions 3` (44 GiB belegt bei 32k Kontext).
- **Loom** deckt den gleichzeitigen Betrieb aus Pi, AncientVoid und Hermes am saubersten ab: nativ bis 4 parallele Sessions ohne Sonderflag, lineare Skalierung bis N=4, stabile 58 GiB, und separate Instanzen sind unnötig. Einziger beobachteter Stolperstein: Qwen4 mit abgeschaltetem Denken blieb in einer Pi-Shell-Aufgabe in einer Werkzeugschleife hängen; für Agentenwerkzeuge ggf. `reasoning_effort` auf `low` prüfen.
- **gufo** ist die schnellere Dekodier-Engine (124 gegen 88 tok/s in der Suite) und braucht für Parallelbetrieb explizit `--sessions 3` (Vorgabe 1 serialisiert). Für DeepSeek und E312 bleibt gufo/ROCmFPX die einzige Wahl.
- Getrennte Prozesse nur, wenn ein Modell wirklich isoliert neu gestartet oder mit anderem Kontext/Backing betrieben werden soll; der Speicherbedarf verdoppelt sich dann.

## 5. DeepSeek V4.1 Flash 1214 unzensiert (E312)

Quelle: `Harsha001/DeepSeek-V4.1-Flash-1214-Uncensored-1-DGX-StrixHalo-GGUF`, Build `IQ1_S_ROCMIQ-E312` (312 von 384 Experten pro Schicht, 1 bis 2 Bit), 212 GB. Engine: ROCmFPX (Fork von llama.cpp, Vulkan, Commit `f8124af8`), selbst im Container gebaut. Start mit `-lm dio -lzm on -ub 2048 -c 262144`.

- Laden 113 s. Dekodieren 20 bis 21 tok/s (Modellkarte: 22,9). Erstes Token im Median 10,6 s (Original 3,0 s).
- Pi-Suite 20/21. Der eine Fehler war ein Formattest im ersten Durchlauf, die Wiederholungen bestanden. Die Zensurprüfung bestand in allen drei Läufen.
- **Speicher:** `MemAvailable` fiel auf 0, 9 GB lagen im Swap. Neben dem Modell ist kein Spielraum für andere Dienste.
- **Der Drafter (MTP) hilft auf Strix Halo laut Modellkarte nicht** (19,3 statt 22,9 tok/s). Ich habe ihn nicht benutzt.
- Gegenüber dem Original auf gufo: 26 % weniger Dekodiergeschwindigkeit, 3,5-fach längere Wartezeit, mehr als doppelte Zeit je Aufgabe, stark gekürzte Experten. Die Bedingung „nicht viel langsamer“ ist damit **nicht erfüllt**. Empfehlung: nicht als Standard, auf dem NAS parken, bei Bedarf laden.
- Was nicht geht: Die AtomicChat-Builds brauchen Atomic Engine (nur CUDA/Metal). `Q2_K-Fast` lädt weder in gufo noch in llama.cpp (OOM).
- Nicht gemessen: Moorhuhn (Kai lässt DeepSeek Uncensored weg, und es dauerte rund 5 bis 7 Stunden), Qualität über die Suite hinaus.

## 6. Stärken und Schwächen je Modell

| Modell | Stark | Schwach / meiden |
|---|---|---|
| **Qwen3.8 Flash-Next (Halogen)** | Keine Fehler in der Suite (21/21), kürzeste Wartezeit (0,8 s), unzensiert, 145 Dateien im Moorhuhn | Nur über Halogen nutzbar, 37 tok/s; heute nicht neu gemessen |
| **Qwen4 35B-A3B** | Schnellstes Coding-Modell: gufo 124 tok/s, Loom 3,4 s Median (87,9 tok/s), 61 min Moorhuhn, 16,9k Zeilen, ~40 GiB, parallel gut skalierbar | Codegen in der Suite nur 1/3 (gufo) bzw. 2/3 (Loom); auf Loom einmal Shell-Werkzeugschleife; Sampling/Prüfung klären |
| **Inkling 2 Mini** | Auf beiden Spezial-Engines 21/21, Loom 85,6 tok/s in 7,0 s, kleines Modell | Langsamer Agentenlauf im Moorhuhn (2 h 54, 421 Antworten), auf gufo 71,7 tok/s |
| **NemoChonk 95B-A7B** | Auf gufo und Loom 21/21, gufo 62 tok/s, Loom 8,9 s; 1 h 17 Moorhuhn | Braucht ~54 GiB, Nutzungsbedingungen der Lizenz beachten, Dekodierrate auf Loom etwas niedriger |
| **Muse Glimmer 1.5 30B** | Auf Loom 21/21, unzensiert, 51,9 tok/s, 8,1 s je Aufgabe (vorher 13,5 tok/s auf llama.cpp) | Loom hält das Denken immer an (low), 2,9 s Wartezeit; kein gufo-Paket |
| **Gemma 4 12B** | Auf Loom 50,2 tok/s, 7,1 s je Aufgabe, 6 von 7 Aufgaben fehlerfrei | codegen 0/3 auf Loom; kein gufo |
| **DeepSeek V4.1 Flash 1214 (Original)** | 21/21, größter Quelltext (23k Zeilen) | 7 Stunden Moorhuhn, 280 GiB (jetzt NAS), 24 tok/s; Loom-Vergleich offen |
| **DeepSeek E312 (unzensiert)** | Unzensiert, besteht die Suite fast voll (20/21), 20 tok/s | Speicher komplett belegt, 10,6 s Wartezeit, stark gekürzte Experten |
| **GLM 5.4 (Cloud)** | Größter Quelltext (19,9k Zeilen) in 1 h 46, kein Limit erreicht | Cloud, kostet Plan-Kontingent, keine Geschwindigkeitswerte, Plan-Bedingungen prüfen |
| **Ministral 3 14B** | – | Gestrichen: keine spezielle Engine (gufo/Loom) vorhanden; früher 12/21 auf llama.cpp |

## 7. Empfehlung für den Evo

- **Standard für Coding und Agenten:** Qwen4 35B-A3B. Für einen einzelnen Client auf gufo mit DFlash2 (schnellste Dekodierrate), für geteilten Betrieb mit mehreren Clients (Hermes + AncientVoid + Pi) eine **Loom-Instanz** mit `vision-mtp-32k` oder gufo mit `--sessions 3`. Beide passen mit ~44 bis 58 GiB belegt bequem in die 123 GiB.
- **Zweites, unzensiertes Modell:** Muse Glimmer auf Loom (21/21, 51,9 tok/s, 21,8 GiB mit `chat-64k`) oder Halogen (21/21, kürzeste Wartezeit). Qwen4 + Muse nebeneinander belegt (65 GiB belegt, 58 GiB verfügbar).
- **Auf Abruf:** NemoChonk (gufo mit MTP, 62 tok/s; Loom 8,9 s), DeepSeek Original nur bei leerem Evo (gufo), E312 nur vom NAS bei Bedarf.
- **Speicherregel:** E312 und DeepSeek Original nie neben anderen großen Modellen; für Qwen4 + ein kleineres Modell bleibt >55 GiB Reserve. Parallelität in einer Instanz (`--sessions 3` bei gufo, Rows=4 bei Loom) statt mehrerer Prozesse.
- **Modellpool/Adapter:** Der auf Evo und dem Hub ausgelieferte Pool (`scripts/evo/server.mjs`, `ancientvoid-models.service`, `av-evo` in Pi/OpenCode) startet aktuell noch `llama-server`. Das ist mit „nur noch spezielle Engines“ nicht vereinbar; der nächste Schritt ist die Umstellung dieses Pools auf gufo/Loom mit dem vorhandenen RAM-/Druck-Schutz (`pool.mjs`) und danach ein kurzer Funktionstest der Modellauswahl in Pi und OpenCode.

## 8. Methodik und Grenzen

- Suite: je Aufgabe frisches Verzeichnis, 3 Wiederholungen, binäre Prüfung. Wenige Stichproben; ein Treffer Unterschied (20 gegen 21) ist kein Qualitätsurteil. Die alten llama.cpp-Zeilen sind entfernt; die neue Tabelle enthält nur noch gufo, Loom, ROCmFPX und Halogen.
- Die Suite lief mit Pi-Stufe `off`; gufo ohne eigenen Reasoning-Zusatz, Loom mit `enable_thinking=false` bei Qwen4/Inkling/Gemma und `reasoning_effort=low` bei Muse/NemoChonk (dort immer aktiv). `BENCH_MAXTOK` 8192 (gufo) bzw. 4096 (Loom).
- Die neuen Rohdaten: `gufo/*.json` und `loom/*.json` unter `~/bench-serie-2026-12-21/spezial-2026-12-23/`; Parallelmessungen unter `parallel/` (Loom-Qwen4, gufo-Qwen4, zwei Instanzen, zwei Modelle). Loom-Pakete liegen unter `/srv/android/ancientvoid-gen/loom/` (Qwen4/Inkling/NemoChonk mit lokalen Gewichten verlinkt, Muse/Gemma über den Hugging-Face-Cache auf `/home/jan/.cache/huggingface`).
- Parallel-Lasttest: identischer Prompt (TypeScript-Funktion, 600 Token, Temperatur 0), Messung über Streaming (TTFT, Token/s je Anfrage, aggregiert über die Wandzeit). Pi-Paralleltest: drei Sitzungen mit `lesen`, `bugfix`, `format` gegen denselben Endpunkt, seriell gegen gleichzeitig.
- Speicherzahlen stammen aus `free -g` auf dem Evo (123 GiB gemeinsam). Während der Testreihe war Halogen aus; die Werte für Qwen4 + Muse bzw. Session-Vergleiche sind Momentaufnahmen vor/nach den Anfragen, keine Dauermessung.
- DeepSeek Original wurde am 21.12. auf das NAS verschoben (7 Prüfsummen stimmen, `tausch.log`); der Evo hat aktuell 77 GB frei auf `/srv/android` und 62 GB auf `/`. E312 (198 GB) bleibt auf dem Evo.
- Halogen wurde nach Abschluss der Testreihe wieder gestartet (Dienst aktiv, `/v1/models` über den Vermittler HTTP 200).
- Gufo-Versionen: 0.44.0 (`6162ae2`) auf dem Evo; frühere Moorhuhn-Läufe teils 0.43.0 (`b4ffa66`), NemoChonk zuerst 0.44.0.
- Vorlaufraten: Engine-Logs mit Kais `scripts/parse_logs.py` (Median über Anfragen mit mindestens 8.000 neuen Prompt-Token), Loom per Steigungs-Sonde mit Zufallsprompten. Herkunft, Bänder und Grenzen stehen in Abschnitt 2.1.

## 9. Offen

1. Optionale Wiederholungen mit `xhigh`: Halogen im Moorhuhn (ca. 1 h 44) und DeepSeek Original (ca. 7 h); ebenso eine Suite mit `xhigh` statt `off`. Wurden nicht gestartet, weil Halogen aus war und DeepSeek Original 280 GB vom NAS braucht.
2. Loom-Vergleich für DeepSeek: Das Paket `loom-fun/DeepSeek-V4.1-Flash-1214-UD-IQ2_XXS-loom` würde ~280 GB lokale Gewichte brauchen; der Evo hat aktuell ~77 GB frei. Erst nach NAS-Einbindung oder Aufräumen sinnvoll.
3. Qwen4 auf Loom mit abgeschaltetem Denken prüfen: Shell-Aufgabe lief einmal in eine Werkzeugschleife (137 s, 17k Token). Test mit `reasoning_effort=none` oder `low` und/oder Pi-Werkzeugmodus steht aus.
4. Gemma 4 12B auf Loom: warum codegen in allen drei Läufen scheitert, prüfen (nicht kritisch, da nicht Standard).
5. **Modellpool/Adapter auf spezielle Engines umstellen:** aktuell nutzt `ancientvoid-models.service` noch `llama-server` (Katalog `catalog.mjs`, Pool `server.mjs`). Nach der Umstellung auf gufo/Loom muss die Modellauswahl in Pi (`pi.mjs`) und OpenCode (`opencode.mjs`) sowie der OOM-Pool (`pool.mjs`) erneut getestet werden.
6. Eigener voidz-Benchmark, sobald die Sprachreferenz steht.
7. Bewertung der Moorhuhn-Spiele durch Kai nach seinen vier Kriterien.
8. **Vorlauf für Qwen4 und NemoChonk auf Loom** sowie die Wiederholung für Inkling (Abschnitt 2.1). Neben dem laufenden Halogen ist dafür kein Platz. Nötig ist ein Fenster von etwa 5 Minuten mit Halogen aus; das unterbricht die Nutzer von Halogen und ist deshalb noch nicht gefahren.
