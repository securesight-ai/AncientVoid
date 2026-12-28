# P128 · Hintergrund und drei Bildschirme, 28.12.2026

Prüfstand Entwicklungsrechner, Ryzen 7 5800X, 16 Threads, Radeon RX 580, Arch Linux, Chromium aus Playwright (1255), Loopback,
Dummy ohne Modell. Werkzeug `scripts/k2-tiles.mjs`, 30 Ereignisse/s je Session, 2560 × 1440. Gemessen wird vom Emit-Stempel
des Hubs bis zur Zeile im DOM. Load (1 min) 5 bis 13: **eine Funktionsprobe, keine Abnahme** (Skill `messlauf`).

## Hintergrund (T128.15): vier Kacheln, abwechselnd gemessen

Vorher ist `860f99e18`, nachher derselbe Stand mit Hintergrund und Bildschirmen. Angaben als Median der Läufe in ms.

| Zeichnen | Stand | Läufe | Median | p95 | > 200 ms je Lauf |
|---|---|---:|---:|---:|---|
| ohne Grafikkarte | vorher | 12 | 53 | 122 | 0 bis 2, einmal 666 |
| ohne Grafikkarte | nachher | 12 | 63 | 145 | 0 bis 14, einmal 705 |
| ohne Grafikkarte | nachher, Kacheln deckend | 4 | 56 | 133 | 1 bis 16 |
| mit Grafikkarte | vorher | 5 | 58 | 143 | 0 bis 25 |
| mit Grafikkarte | nachher | 5 | 58 | 145 | 0 bis 28 |

Ohne Grafikkarte kostet der Hintergrund rund 10 ms, vor allem durch die durchscheinenden Kacheln. Mit Grafikkarte ist kein
Unterschied messbar. Eigene Ebenen (`will-change`) brachten nichts und sind nicht drin.

## Drei Bildschirme (T128.19), mit Grafikkarte

| Aufbau | Läufe | Median | p95 | > 200 ms |
|---|---:|---|---|---|
| 1 Bildschirm mit 4 Sessions (120 Ereignisse/s) | 5 | 56 bis 60 | 130 bis 141 | 0,04 bis 0,25 % |
| 3 Bildschirme mit je 4 Sessions (360 Ereignisse/s) | 5 | 85 bis 90, einmal 161 | 182 bis 199, einmal 533 | 2,7 bis 4,8 %, einmal 42 % |
| 3 Bildschirme mit je 1 Session, der Fall aus K2 | 3 | 16 bis 25 | 25 bis 104 | 0 |

Offene WebSockets je Bildschirm: 4, eine je Session, keine zusätzlichen. Hub-Prozess 20 bis 26 % eines Kerns. Jeder Bildschirm
ist ein eigener Prozess und lastet bei 120 Ereignissen/s einen Kern aus, auch allein.

## Was das nicht sagt

- K2 (ein Verlauf mit 30 Ereignissen/s) hält auf drei Bildschirmen. **Drei mal vier dauerhaft schreibende Sessions halten die
  200 ms auf diesem belasteten Rechner nicht**, vier Sessions auf einem Bildschirm knapp nicht. Der zweite Befund besteht auch
  ohne P128.
- Auf ruhigem Rechner (Load unter 2) nicht gemessen. Echte Sessions schreiben selten dauerhaft 30 Ereignisse/s.
- Einzelne Ausreißerläufe fallen mit Fremdlast zusammen und sind nicht weiter untersucht.
