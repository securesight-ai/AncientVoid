# llama.cpp auf dem EVO-X2: Vulkan gegen CPU am 19. Dezember 2026

Funktionsprobe mit Zahlen für Abschnitt 6 des Masterplans 2.0 (llama.cpp
Vulkan gegen CPU auf demselben Programm). Keine Leistungsabnahme: Die
Maschine war nicht in Ruhe. Stand `d936985e3`, Skript und Rohdateien liegen
nicht im Repo.

## Prüfstand

- GMKtec EVO-X2, BIOS 1.12, Ryzen AI Max+ 395, Radeon 8060S (gfx1151), 123 GiB
  RAM. Linux 7.2.11-arch1-1, Mesa und RADV 26.2.5. VRAM 2,0 GiB, GTT-Grenze
  123,5 GiB, vor dem Lauf 22,2 GiB belegt (Halogen).
- `llama-server` b13517 (`075e6c75d`, 1.2.0-dev, vorab gebaut für Linux
  x86_64), Ordner `~/tools/llama-b13517`. `--list-devices` meldet
  `Vulkan0: AMD Radeon 8060S Graphics (RADV STRIX_HALO)`.
- Gleiche Gewichte und Startparameter für beide Betriebsarten:
  `-c 16384 --no-context-shift --no-webui --cache-ram 512 -np 1 --jinja
  --threads 8`, eigener Port 18351, eigene systemd-Einheit mit
  `MemoryMax` 20–48 GiB und `MemorySwapMax=0`. CPU: `--device none
  --load-mode none` (wie der Pool). Vulkan: `-ngl 99` ohne `--device none`.
- Messwerkzeug: die Zeile `print_timing` des Servers im Journal je Anfrage.
  Temperatur 0, ein Slot.
- Je Modell und Betriebsart: 1 Aufwärmen, 3 Vorlauf, 3 Schreiben. Jeder
  Vorlauf hat einen eigenen Anfang (ohne das griff der Prefix-Cache: 0,6 s
  statt 30 s).

| Anfrage | Auftrag | Ausgabegrenze |
|---|---|---|
| Vorlauf | 2.549 bis 2.891 Token deutschsprachiger Text, danach „Antworte nur mit OK." | 4 Token |
| Schreiben | „Zähle von 1 bis 150. Schreibe nur die Zahlen, durch Komma getrennt." | 400 Token, endete immer an der Grenze |

## Rohzahlen

Median aus drei Wiederholungen, Spanne in Klammern.

| Modell | Quant | Betrieb | bereit nach s | Vorlauf tok/s | Schreiben tok/s | Spitze der Einheit GiB |
|---|---|---|---:|---|---|---:|
| Qwen4 35B A3B | UD-Q4_K_M | CPU | 22 | 105 (102–110) | 16,5 (16,3–17,0) | 27,3 |
| Qwen4 35B A3B | UD-Q4_K_M | Vulkan | 25 | 1.231 (1.156–1.239) | 49,4 (49,1–49,6) | 11,6 |
| Gemma 4 12B | QAT UD-Q4_K_XL | CPU | 4 | 78 (75–78) | 5,3 (5,2–5,3) | 10,6 |
| Gemma 4 12B | QAT UD-Q4_K_XL | Vulkan | 7 | 809 (680–811) | 29,8 (29,8–29,9) | 5,8 |
| Ministral 3 14B | Q5_K_M | CPU | 11 | 109 (109–110) | 7,8 (6,4–7,8) | 18,2 |
| Ministral 3 14B | Q5_K_M | Vulkan | 13 | 694 (691–701) | 21,0 (21,0–21,1) | 3,1 |
| Muse Glimmer 1.5 30B | Q4_K_M | CPU | 20 | 26 (26–27) | 4,2 (3,8–4,3) | 26,7 |
| Muse Glimmer 1.5 30B | Q4_K_M | Vulkan | 13 | 348 (346–349) | 12,9 (12,9–12,9) | 2,8 |

Vulkan gegen CPU: Vorlauf 6,4- bis 13,1-mal, Schreiben 2,7- bis 5,7-mal.
Zeit bis zum ersten Token bei rund 2.700 Token Vorlauf: Qwen4 24,3 s gegen
2,1 s, Gemma 34,6 s gegen 3,3 s, Muse 104,1 s gegen 7,9 s.

Die Spitze der Einheit ist für Vulkan kein Speichermaß: Die Gewichte liegen
im GTT und werden der Einheit nicht zugerechnet. GTT-Belegung des Laufs:
Gemma 30,1 GiB, Ministral 33,8 GiB, Muse 38,6 GiB, Qwen4 44,4 GiB, jeweils
mit Halogen. Am wenigsten verfügbar waren 49 GiB während Qwen4 auf Vulkan.

## Ruhe

Load (1 min) 7,2 bis 15,8 im Lauf, PSI `full` über 60 s bis 13,9 % (Ministral
auf CPU), 10,8 % beim Laden von Gemma auf Vulkan, 9,1 % bei Qwen4 auf CPU.
Die Last stammt zu großen Teilen vom Lauf selbst und von fremden Diensten.
Die CPU-Werte sind deshalb eine untere Schätzung.

## Was das nicht sagt

Kein Leistungsnachweis nach den Regeln des Skills: keine Ruhe, keine
Wiederholung an einem anderen Tag, kein Ausschluss von Fremdlast. Vier Modelle,
eine Kontextlänge, ein Slot, kein Flash-Attention-Schalter, keine anderen
Thread-Zahlen. Die Schreibanfrage misst reines Zählen ohne Werkzeuge. Nicht
gemessen: Qualität der Ausgaben, Energie, Temperatur, Verhalten über
Dauerlast, Gleichzeitigkeit mit einer laufenden Halogen-Anfrage. Ein
Vulkan-Modell teilt sich GTT und Rechenzeit mit Halogen; das Limit der
Einheit von 44 GiB greift für GTT nicht.

## Nachtrag 23:22 Uhr: NemoChonk und Inkling 2 Mini

Gleicher Prüfstand und gleiche Anfragen, nach dem ersten Lauf ergänzt.
Je drei Wiederholungen mit eigenem Anfang, die Spanne war bei allen unter
2 %.

| Modell | Quant | Betrieb | bereit nach s | Vorlauf tok/s | Schreib-Token | Schreiben tok/s | Spitze der Einheit GiB |
|---|---|---|---:|---|---:|---|---:|
| NemoChonk Nano 95B-A7B | UD-Q4_K_XL | CPU | 49 | 43,2 (42,4–45,0) | 400 | 10,6 (10,5–10,9) | 54,2 |
| NemoChonk Nano 95B-A7B | UD-Q4_K_XL | Vulkan | 36 | 598 (575–601) | 400 | 32,4 (32,1–32,5) | 1,7 |
| Inkling 2 Mini | UD-Q4_K_M | CPU | 11 | 41,7 (ein Lauf) | 400 | 12,7 (12,6–12,8) | 19,5 |

Der Vorlauftext ergibt bei NemoChonk 2.413 Token, bei Inkling 2 Mini 2.811.
Beide Modelle antworten mit einem Reasoning-Teil vor dem sichtbaren Text; bei
16 oder 400 Ausgabetoken blieb die sichtbare Antwort leer. Der Werkzeugaufruf
`lookup(city="Berlin")` kam nach 95 (NemoChonk) und 138 (Inkling 2 Mini)
Reasoning-Token. Grenze der Einheit 64 GiB bei NemoChonk, 28 GiB bei Inkling.

Ruhe: Last (1 min) bis 10,6, PSI `full` über 60 s bis 8,6 %, GTT bis 72,4 GiB,
mindestens 33 GiB verfügbar während NemoChonk auf Vulkan.

NemoChonk passt auf der CPU mit 54 GiB nicht in das Limit des Pools von
44 GiB, auf Vulkan nur über GTT, das die Einheit nicht misst.
